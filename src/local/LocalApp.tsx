import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconPlus,
  IconLayoutDashboard,
  IconWallet,
  IconChartBar,
  IconSettings,
  IconShieldCheck,
  IconBuildingBank,
  IconCalendar,
  IconDownload,
  IconUpload,
  IconChevronRight,
  IconSearch,
  IconX,
  IconCheck,
  IconDots,
  IconDeviceMobile,
  IconRefresh,
  IconLeaf,
  IconFileDescription,
  IconClock,
  IconTrendingUp,
  IconCoin,
  IconChevronDown,
} from "@tabler/icons-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { useRegisterSW } from "virtual:pwa-register/react";
import {
  csv,
  days,
  decimal,
  endOfTerm,
  interestFen,
  money,
  monthBounds,
  plusDays,
  status,
  sumEarned,
  today,
  validateDeposit,
} from "./domain";
import type { Deposit } from "./domain";
import { transact } from "./storage";
import { makeBackup, parseBackup } from "./backup";
import type { Backup } from "./backup";
import { demoDeposits } from "./demo";

type Page = "overview" | "deposits" | "stats" | "settings";
const pages = [
  { id: "overview", label: "总览", icon: IconLayoutDashboard },
  { id: "deposits", label: "我的存单", icon: IconWallet },
  { id: "stats", label: "收益统计", icon: IconChartBar },
  { id: "settings", label: "设置与备份", icon: IconSettings },
] as const;
const sum = (list: Deposit[], fn: (d: Deposit) => bigint) => list.reduce((s, d) => s + fn(d), 0n);
const msg = (e: unknown) => (e instanceof Error ? e.message : "操作失败，请重试");
function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function Metric({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: bigint;
  detail: string;
  icon: typeof IconWallet;
}) {
  return (
    <div className="metric">
      <div className="metric-top">
        <span>{label}</span>
        <Icon size={20} stroke={1.6} />
      </div>
      <div className="metric-value">
        <span>¥</span>
        {money(value)}
      </div>
      <div className="secondary">{detail}</div>
    </div>
  );
}
function Empty({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <IconFileDescription size={32} stroke={1.4} />
      </div>
      <h3>把每一张存单，安心收在这里</h3>
      <p>录入本金、利率和存期，收益与到期日一目了然。</p>
      <button className="primary" onClick={onAdd}>
        <IconPlus size={18} />
        添加第一张存单
      </button>
    </div>
  );
}
export default function LocalApp() {
  const [page, setPage] = useState<Page>("overview"),
    [list, setList] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [loadError, setLoadError] = useState("");
  const [date, setDate] = useState(today()),
    [online, setOnline] = useState(navigator.onLine);
  const [editor, setEditor] = useState<Deposit | "new" | null>(null),
    [detail, setDetail] = useState<Deposit | null>(null);
  const [remove, setRemove] = useState<Deposit | null>(null),
    [restore, setRestore] = useState<Backup | null>(null);
  const [search, setSearch] = useState(""),
    [bank, setBank] = useState("全部银行"),
    [filter, setFilter] = useState("全部状态"),
    [sort, setSort] = useState("end");
  const [from, setFrom] = useState(`${date.slice(0, 4)}-01-01`),
    [to, setTo] = useState(date),
    [large, setLarge] = useState(false);
  const [backupTime, setBackupTime] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null),
    channel = useRef<BroadcastChannel | null>(null);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: () =>
      notifications.show({
        color: "orange",
        title: "离线准备未完成",
        message: "当前仍可在线使用，请联网刷新后重试。",
      }),
  });
  async function reload() {
    try {
      setList(await transact());
      setLoadError("");
    } catch (e) {
      setLoadError(msg(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void reload();
    try {
      setBackupTime(localStorage.getItem("cundan-last-backup"));
      setLarge(localStorage.getItem("cundan-large") === "true");
    } catch {
      /* IndexedDB errors are surfaced separately. */
    }
    const tick = () => {
      setDate(today());
      setOnline(navigator.onLine);
    };
    const visible = () => {
      tick();
      if (document.visibilityState === "visible") void reload();
    };
    const timer = setInterval(tick, 30000);
    window.addEventListener("online", tick);
    window.addEventListener("offline", tick);
    document.addEventListener("visibilitychange", visible);
    if ("BroadcastChannel" in window) {
      channel.current = new BroadcastChannel("cundan-changes");
      channel.current.onmessage = () => void reload();
    }
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", tick);
      window.removeEventListener("offline", tick);
      document.removeEventListener("visibilitychange", visible);
      channel.current?.close();
    };
  }, []);
  async function mutate(fn: (rows: Deposit[]) => Deposit[], success: string): Promise<boolean> {
    if (busy || loading || loadError) return false;
    setBusy(true);
    try {
      const rows = await transact(fn);
      setList(rows);
      channel.current?.postMessage("updated");
      notifications.show({ color: "teal", message: success, icon: <IconCheck size={18} /> });
      return true;
    } catch (e) {
      notifications.show({ color: "red", title: "未保存", message: msg(e), autoClose: false });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const active = list.filter((d) => status(d, date) === "存续中");
  const held = list.filter((d) => status(d, date) !== "已领取");
  const due = list
    .filter((d) => d.end <= plusDays(date, 30) && !d.received)
    .sort((a, b) => a.end.localeCompare(b.end));
  const banks = [...new Set(list.map((d) => d.bank))].sort();
  const monthStart = monthBounds(date)[0];
  const daily = sumEarned(list, date, plusDays(date, 1));
  const monthly = sumEarned(list, monthStart, plusDays(date, 1));
  const accrued = sumEarned(list, "1900-01-01", plusDays(date, 1));
  const visibleList = list
    .filter(
      (d) =>
        `${d.name} ${d.bank}`.toLowerCase().includes(search.toLowerCase()) &&
        (bank === "全部银行" || bank === d.bank) &&
        (filter === "全部状态" || status(d, date) === filter),
    )
    .sort((a, b) =>
      sort === "amount"
        ? Number(decimal(b.principal) - decimal(a.principal))
        : sort === "rate"
          ? Number(b.rate) - Number(a.rate)
          : a.end.localeCompare(b.end),
    );
  const chartStart = new Date(`${date}T00:00:00Z`);
  const chart = Array.from({ length: 6 }, (_, i) => {
    const first = new Date(
      Date.UTC(chartStart.getUTCFullYear(), chartStart.getUTCMonth() - 5 + i, 1),
    )
      .toISOString()
      .slice(0, 10);
    return {
      month: `${Number(first.slice(5, 7))}月`,
      year: first.slice(0, 4),
      interest: Number(sumEarned(list, first, endOfTerm(first, 1, "months"))) / 100,
    };
  });
  function exportBackup() {
    download(
      JSON.stringify(makeBackup(list), null, 2),
      `存单管家备份-${date}.json`,
      "application/json;charset=utf-8",
    );
    const timestamp = new Date().toISOString();
    setBackupTime(timestamp);
    try {
      localStorage.setItem("cundan-last-backup", timestamp);
    } catch {
      /* Export remains usable. */
    }
    notifications.show({ message: "备份文件已生成，请确认保存到“文件”或 iCloud 云盘。" });
  }
  async function chooseBackup(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 10_000_000) throw new Error("备份文件超过 10 MB");
      setRestore(parseBackup(await file.text()));
    } catch (e) {
      notifications.show({ color: "red", title: "未导入", message: msg(e) });
    }
  }
  const switchPage = (next: Page) => {
    setPage(next);
    window.scrollTo({ top: 0 });
  };
  const canWrite = !loading && !busy && !loadError;
  const row = (d: Deposit) => (
    <button className="deposit-row" key={d.id} onClick={() => setDetail(d)}>
      <span className="bank-logo">
        <IconBuildingBank size={23} stroke={1.6} />
      </span>
      <span className="deposit-identity">
        <strong>{d.name}</strong>
        <span>
          {d.bank} · {d.term}
          {d.unit === "months" ? "个月" : "天"}
        </span>
      </span>
      <span className="deposit-principal">
        <strong>¥{money(decimal(d.principal))}</strong>
        <span>
          年利率 <b>{d.rate}%</b>
        </span>
      </span>
      <span className="deposit-date">
        <strong>{d.end}</strong>
        <span>到期日</span>
      </span>
      <span
        className={`badge ${status(d, date) === "存续中" ? "green" : d.end <= date && !d.received ? "orange" : ""}`}
      >
        {status(d, date)}
      </span>
      <IconChevronRight className="row-chevron" size={17} />
    </button>
  );
  return (
    <div className={`shell ${large ? "large-text" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">
            <IconLeaf size={25} />
          </span>
          <div>
            存单管家<small>把时间，存成收益</small>
          </div>
        </div>
        <div className="nav-caption">我的资产</div>
        <nav>
          {pages.map((p) => (
            <button
              key={p.id}
              className={page === p.id ? "selected" : ""}
              onClick={() => switchPage(p.id)}
              aria-current={page === p.id ? "page" : undefined}
            >
              <p.icon size={21} stroke={1.7} />
              {p.label}
              {page === p.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <IconShieldCheck size={25} stroke={1.5} />
          <strong>资产信息，只属于你</strong>
          <p>
            数据仅存于当前浏览器
            <br />
            记得定期导出备份
          </p>
          <span>LOCAL FIRST · 私密记录</span>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="breadcrumb">
            我的资产 <span>/</span> {pages.find((p) => p.id === page)?.label}
          </span>
          <span className="local-indicator">
            <IconShieldCheck size={16} />
            本地存储
          </span>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {date.replaceAll("-", ".")} ·{" "}
                {new Intl.DateTimeFormat("zh-CN", {
                  weekday: "long",
                  timeZone: "Asia/Shanghai",
                }).format(new Date())}
              </div>
              <h1>
                {page === "overview"
                  ? "每一份积累，都看得见"
                  : page === "deposits"
                    ? "我的存单"
                    : page === "stats"
                      ? "让收益清晰可见"
                      : "安心记录，妥善保存"}
              </h1>
              <p>
                {page === "overview"
                  ? "管理你的存单，让时间的回报一目了然。"
                  : page === "deposits"
                    ? `共 ${list.length} 张存单，记录每一笔踏实的积累。`
                    : page === "stats"
                      ? "了解利息如何积累，安排接下来的每一步。"
                      : "存单留在你的设备上，备份由你掌握。"}
              </p>
            </div>
            {page !== "settings" && (
              <button className="primary" disabled={!canWrite} onClick={() => setEditor("new")}>
                <IconPlus size={19} />
                新增存单
              </button>
            )}
          </div>
          {!online && (
            <div className="notice">
              <IconDeviceMobile size={19} />
              正在离线使用，存单仍可在本机查看和保存。
            </div>
          )}
          {needRefresh && (
            <div className="notice">
              新版本已准备好。
              <button className="text-button" onClick={() => void updateServiceWorker(true)}>
                刷新更新
              </button>
            </div>
          )}
          {loadError && (
            <div role="alert" className="notice error">
              {loadError}
              <button
                className="text-button"
                onClick={() => {
                  setLoading(true);
                  void reload();
                }}
              >
                重试读取
              </button>
            </div>
          )}
          {loading ? (
            <div className="loading" role="status">
              <IconRefresh size={24} />
              正在读取本地存单…
            </div>
          ) : (
            <>
              {page === "overview" && (
                <>
                  <section className="hero">
                    <div className="hero-main">
                      <span className="hero-label">
                        <IconWallet size={19} />
                        在存本金
                      </span>
                      <div className="hero-amount">
                        <span>¥</span>
                        {money(sum(active, (d) => decimal(d.principal)))}
                      </div>
                      <div className="hero-meta">
                        <span>{active.length} 张存续中</span>
                        <i />
                        <span>{banks.length} 家银行</span>
                        <i />
                        <span>人民币 CNY</span>
                      </div>
                    </div>
                    <div className="hero-side">
                      <span>待领取及未到期本金</span>
                      <strong>¥{money(sum(held, (d) => decimal(d.principal)))}</strong>
                      <div>
                        <IconShieldCheck size={16} />
                        本地保存 · 无需账号
                      </div>
                    </div>
                    <div className="hero-decoration" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                  </section>
                  <section className="metrics">
                    <Metric
                      label="今日估算利息"
                      value={daily}
                      detail="按存期每日分摊"
                      icon={IconTrendingUp}
                    />
                    <Metric
                      label="本月累计计提"
                      value={monthly}
                      detail="含今日，按北京时间"
                      icon={IconCalendar}
                    />
                    <Metric
                      label="预计到期总利息"
                      value={sum(list, interestFen)}
                      detail="全部已录入存单的整期利息"
                      icon={IconCoin}
                    />
                  </section>
                  <div className="dashboard-grid">
                    <section className="panel chart-panel">
                      <div className="section-heading">
                        <div>
                          <h2>每月利息，一点点积累</h2>
                          <p>近六个月 · 按完整自然月估算</p>
                        </div>
                        <span className="chart-legend">
                          <i />
                          计提利息
                        </span>
                      </div>
                      <InterestChart data={chart} />
                    </section>
                    <section className="panel maturity-panel">
                      <div className="section-heading">
                        <h2>
                          到期提醒 <span className="count">{due.length}</span>
                        </h2>
                        <IconClock size={20} />
                      </div>
                      <p className="secondary">待领取及未来 30 天到期</p>
                      <div className="due-list">
                        {due.length ? (
                          due.slice(0, 3).map((d) => (
                            <button key={d.id} className="due-item" onClick={() => setDetail(d)}>
                              <span className="due-date">
                                <strong>{d.end.slice(8)}</strong>
                                <small>{Number(d.end.slice(5, 7))}月</small>
                              </span>
                              <span>
                                <strong>{d.bank}</strong>
                                <small>本息 ¥{money(decimal(d.principal) + interestFen(d))}</small>
                              </span>
                              <span className={`due-tag ${d.end <= date ? "overdue" : ""}`}>
                                {d.end <= date ? "待领取" : `${days(date, d.end)}天后`}
                              </span>
                            </button>
                          ))
                        ) : (
                          <div className="due-empty">
                            <IconCalendar size={32} stroke={1.2} />
                            <p>近期暂无到期存单</p>
                            <small>到期安排会显示在这里</small>
                          </div>
                        )}
                      </div>
                      <button
                        className="panel-link"
                        onClick={() => {
                          setFilter("全部状态");
                          switchPage("deposits");
                        }}
                      >
                        查看全部存单
                        <IconChevronRight size={16} />
                      </button>
                    </section>
                  </div>
                  <section className="panel">
                    <div className="section-heading">
                      <h2>
                        我的存单 <span className="count">{list.length}</span>
                      </h2>
                      <button className="text-button" onClick={() => switchPage("deposits")}>
                        全部存单
                        <IconChevronRight size={16} />
                      </button>
                    </div>
                    {list.length ? (
                      <div className="deposit-list">
                        {[...list]
                          .sort((a, b) => a.end.localeCompare(b.end))
                          .slice(0, 4)
                          .map(row)}
                      </div>
                    ) : (
                      <Empty onAdd={() => setEditor("new")} />
                    )}
                  </section>
                  {!list.length && (
                    <button
                      disabled={!canWrite}
                      className="demo-link"
                      onClick={() =>
                        void mutate((rows) => {
                          if (rows.length) throw new Error("已有存单，未加载示例");
                          return demoDeposits();
                        }, "已加载示例存单；示例利率仅供演示")
                      }
                    >
                      先用示例存单看看效果
                    </button>
                  )}
                </>
              )}
              {page === "deposits" && (
                <>
                  <section className="filterbar">
                    <label className="searchbox">
                      <IconSearch size={19} />
                      <input
                        aria-label="搜索存单或银行"
                        placeholder="搜索存单名称、银行…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <div className="filters">
                      <SelectControl
                        label="银行筛选"
                        value={bank}
                        onChange={setBank}
                        options={["全部银行", ...banks]}
                      />
                      <SelectControl
                        label="状态筛选"
                        value={filter}
                        onChange={setFilter}
                        options={["全部状态", "待起息", "存续中", "到期待领取", "已领取"]}
                      />
                      <SelectControl
                        label="存单排序"
                        value={sort}
                        onChange={setSort}
                        options={[
                          { value: "end", label: "到期日优先" },
                          { value: "amount", label: "本金从高到低" },
                          { value: "rate", label: "利率从高到低" },
                        ]}
                      />
                    </div>
                  </section>
                  <section className="panel">
                    <div className="section-heading">
                      <h2>
                        存单清单 <span className="count">{visibleList.length}</span>
                      </h2>
                      <button
                        className="text-button"
                        onClick={() =>
                          download(
                            csv(visibleList),
                            `存单清单-${date}.csv`,
                            "text/csv;charset=utf-8",
                          )
                        }
                      >
                        <IconDownload size={17} />
                        导出清单
                      </button>
                    </div>
                    {!list.length ? (
                      <Empty onAdd={() => setEditor("new")} />
                    ) : visibleList.length ? (
                      visibleList.map(row)
                    ) : (
                      <div className="empty">
                        <h3>没有符合条件的存单</h3>
                        <button
                          className="text-button"
                          onClick={() => {
                            setSearch("");
                            setBank("全部银行");
                            setFilter("全部状态");
                          }}
                        >
                          清除筛选
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}
              {page === "stats" && (
                <>
                  <section className="metrics">
                    <Metric
                      label="累计计提利息"
                      value={accrued}
                      detail="从起息日累计至今日，含已领取存单"
                      icon={IconTrendingUp}
                    />
                    <Metric
                      label="已领取利息"
                      value={sum(
                        list.filter((d) => d.received && d.end <= date),
                        interestFen,
                      )}
                      detail="以你手动确认领取为准"
                      icon={IconCheck}
                    />
                    <Metric
                      label="待领取到期利息"
                      value={sum(
                        list.filter((d) => !d.received && d.end <= date),
                        interestFen,
                      )}
                      detail="已到期，但尚未确认领取"
                      icon={IconClock}
                    />
                  </section>
                  <section className="panel range-panel">
                    <div className="section-heading">
                      <div>
                        <h2>自选区间收益</h2>
                        <p>按日期区间计算，包含所选起止日</p>
                      </div>
                    </div>
                    <div className="range-form">
                      <label>
                        开始日期
                        <input
                          type="date"
                          value={from}
                          max={to}
                          onChange={(e) => setFrom(e.target.value)}
                        />
                      </label>
                      <span>至</span>
                      <label>
                        结束日期
                        <input
                          type="date"
                          value={to}
                          min={from}
                          onChange={(e) => setTo(e.target.value)}
                        />
                      </label>
                      <div className="range-total">
                        <span>区间估算计提</span>
                        <strong>
                          {from && to && from <= to
                            ? `¥${money(sumEarned(list, from, plusDays(to, 1)))}`
                            : "请选择有效日期"}
                        </strong>
                      </div>
                    </div>
                  </section>
                  <div className="dashboard-grid">
                    <section className="panel chart-panel">
                      <div className="section-heading">
                        <div>
                          <h2>月度计提走势</h2>
                          <p>本月包含尚未经过的日期，作为整月预测</p>
                        </div>
                      </div>
                      <InterestChart data={chart} />
                    </section>
                    <section className="panel">
                      <div className="section-heading">
                        <h2>本金分布</h2>
                        <IconBuildingBank size={20} />
                      </div>
                      {banks.length ? (
                        banks.map((b) => {
                          const principal = sum(
                            held.filter((d) => d.bank === b),
                            (d) => decimal(d.principal),
                          );
                          const total = sum(held, (d) => decimal(d.principal));
                          const pct = total ? Number((principal * 10000n) / total) / 100 : 0;
                          return (
                            <div className="bank-stat" key={b}>
                              <div>
                                <strong>{b}</strong>
                                <span>{pct.toFixed(1)}%</span>
                              </div>
                              <div className="bank-track">
                                <i style={{ width: `${pct}%` }} />
                              </div>
                              <small>¥{money(principal)}</small>
                            </div>
                          );
                        })
                      ) : (
                        <div className="due-empty">录入存单后查看银行分布</div>
                      )}
                    </section>
                  </div>
                  <section className="panel">
                    <div className="section-heading">
                      <h2>逐月明细</h2>
                      <span className="secondary">整月估算</span>
                    </div>
                    {chart.map((c) => (
                      <div className="month-row" key={`${c.year}-${c.month}`}>
                        <span>
                          {c.year}年 {c.month}
                        </span>
                        <strong>
                          ¥
                          {c.interest.toLocaleString("zh-CN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </strong>
                      </div>
                    ))}
                  </section>
                </>
              )}
              {page === "settings" && (
                <div className="settings-grid">
                  <section className="panel">
                    <div className="section-heading">
                      <h2>数据备份</h2>
                      <IconShieldCheck size={21} />
                    </div>
                    <p className="settings-copy">
                      存单仅保存在当前浏览器。换手机、换浏览器或清除网站数据前，请先导出完整备份。
                    </p>
                    <div className="backup-status">
                      <IconFileDescription size={24} />
                      <span>
                        <strong>{list.length} 张存单</strong>
                        <small>
                          {backupTime
                            ? `上次生成备份：${new Date(backupTime).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}`
                            : "尚未生成备份"}
                        </small>
                      </span>
                    </div>
                    <div className="button-row">
                      <button
                        className="primary"
                        disabled={!!loadError || loading || busy}
                        onClick={exportBackup}
                      >
                        <IconDownload size={18} />
                        导出完整备份
                      </button>
                      <button
                        className="secondary-button"
                        disabled={!canWrite}
                        onClick={() => fileRef.current?.click()}
                      >
                        <IconUpload size={18} />
                        恢复备份
                      </button>
                    </div>
                    <input
                      hidden
                      ref={fileRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => {
                        void chooseBackup(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <button
                      className="text-button export-csv"
                      disabled={!!loadError}
                      onClick={() =>
                        download(csv(list), `存单清单-${date}.csv`, "text/csv;charset=utf-8")
                      }
                    >
                      导出 CSV 清单（用于查看，无法恢复完整数据）
                    </button>
                    <p className="secondary">备份包含本金和利率等信息，请存放在你信任的位置。</p>
                  </section>
                  <section className="panel">
                    <div className="section-heading">
                      <h2>在 iPhone 上使用</h2>
                      <IconDeviceMobile size={22} />
                    </div>
                    <ol className="install-steps">
                      <li>在 Safari 浏览器打开本站。</li>
                      <li>轻点“共享”，选择“添加到主屏幕”。</li>
                      <li>以后点主屏幕图标，即可查看存单。</li>
                    </ol>
                    <div className="notice compact">
                      {offlineReady
                        ? "离线资源已就绪，断网后也能使用。"
                        : "首次联网打开并完成资源缓存后，可离线使用。"}
                    </div>
                    <p className="secondary">
                      浏览器与主屏幕应用可能使用独立存储。请在最终使用的入口录入，或通过备份恢复。
                    </p>
                  </section>
                  <section className="panel">
                    <div className="section-heading">
                      <h2>阅读设置</h2>
                    </div>
                    <label className="toggle-row">
                      <span>
                        <strong>大字号模式</strong>
                        <small>让文字和金额更易读</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={large}
                        onChange={(e) => {
                          setLarge(e.target.checked);
                          try {
                            localStorage.setItem("cundan-large", String(e.target.checked));
                          } catch {
                            /* Session preference still works. */
                          }
                        }}
                      />
                    </label>
                  </section>
                  <section className="panel">
                    <div className="section-heading">
                      <h2>关于计息</h2>
                    </div>
                    <p className="settings-copy">
                      整月存期默认按“本金 × 年利率 × 月数 ÷ 12”估算；按天存期按实际天数 ÷
                      365。若填写银行约定到期利息，以约定值为准。
                    </p>
                    <p className="settings-copy">
                      每日计提是将整期利息按实际存期天数平均分摊。起息日计入，到期日不再增长；每日和区间金额先汇总再四舍五入，可能与逐行显示值相加略有差异。
                    </p>
                    <p className="secondary">
                      第一版支持人民币、固定利率、到期一次还本付息；不处理提前支取、分期付息和自动续存。基于
                      MIT 许可的{" "}
                      <a
                        href="https://github.com/kitckso/yield-log"
                        target="_blank"
                        rel="noreferrer"
                      >
                        YieldLog
                      </a>{" "}
                      改造。
                    </p>
                  </section>
                </div>
              )}
            </>
          )}
          <footer className="main-footer">
            <IconShieldCheck size={15} />
            <span>收益为估算计提，实际付息以银行存单约定为准。</span>
            <span className="footer-brand">存单管家</span>
          </footer>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="主导航">
        {pages.map((p) => (
          <button
            key={p.id}
            className={page === p.id ? "selected" : ""}
            onClick={() => switchPage(p.id)}
            aria-current={page === p.id ? "page" : undefined}
          >
            <p.icon size={23} stroke={1.7} />
            <span>
              {p.id === "settings"
                ? "设置"
                : p.id === "deposits"
                  ? "存单"
                  : p.id === "stats"
                    ? "统计"
                    : "总览"}
            </span>
          </button>
        ))}
      </nav>
      <Modal
        opened={editor !== null}
        onClose={() => !busy && setEditor(null)}
        title={editor === "new" ? "新增存单" : "编辑存单"}
        centered
        size="lg"
        closeOnClickOutside={!busy}
        closeOnEscape={!busy}
      >
        {editor && (
          <DepositEditor
            key={editor === "new" ? "new" : editor.id}
            initial={editor === "new" ? null : editor}
            banks={banks}
            busy={busy}
            date={date}
            onCancel={() => setEditor(null)}
            onSave={async (d) => {
              if (
                await mutate((rows) => {
                  const exists = rows.some((x) => x.id === d.id);
                  if (editor !== "new" && !exists)
                    throw new Error("这张存单已在其他页面删除，请重新打开");
                  return exists ? rows.map((x) => (x.id === d.id ? d : x)) : [...rows, d];
                }, "存单已保存到本机")
              )
                setEditor(null);
            }}
          />
        )}
      </Modal>
      <Modal
        opened={!!detail}
        onClose={() => !busy && setDetail(null)}
        title="存单详情"
        centered
        size="md"
      >
        {detail && (
          <>
            <div className="detail-bank">
              <span className="bank-logo">
                <IconBuildingBank size={28} />
              </span>
              <div>
                <h2>{detail.name}</h2>
                <p>{detail.bank}</p>
              </div>
            </div>
            <div className="detail-amount">
              <small>存单本金</small>
              <strong>¥{money(decimal(detail.principal))}</strong>
              <span className="badge green">{status(detail, date)}</span>
            </div>
            <dl className="detail-grid">
              <dt>年利率</dt>
              <dd>{detail.rate}%</dd>
              <dt>起息日</dt>
              <dd>{detail.start}</dd>
              <dt>到期日</dt>
              <dd>{detail.end}</dd>
              <dt>整期利息</dt>
              <dd>¥{money(interestFen(detail))}</dd>
              <dt>到期本息</dt>
              <dd>¥{money(decimal(detail.principal) + interestFen(detail))}</dd>
              <dt>累计估算计提</dt>
              <dd>¥{money(sumEarned([detail], detail.start, plusDays(date, 1)))}</dd>
              <dt>计息依据</dt>
              <dd>
                {detail.agreedInterest !== null
                  ? "银行约定利息"
                  : detail.unit === "months"
                    ? "整月单利估算"
                    : "实际天数 / 365"}
              </dd>
            </dl>
            <div className="button-row">
              <button
                className="secondary-button"
                disabled={!canWrite}
                onClick={() => {
                  setEditor(detail);
                  setDetail(null);
                }}
              >
                <IconDots size={18} />
                编辑存单
              </button>
              <button
                className="danger-link"
                disabled={!canWrite}
                onClick={() => {
                  setRemove(detail);
                  setDetail(null);
                }}
              >
                删除
              </button>
            </div>
            {detail.end <= date && (
              <button
                className="primary full"
                disabled={!canWrite}
                onClick={async () => {
                  if (
                    await mutate(
                      (rows) =>
                        rows.map((d) =>
                          d.id === detail.id ? { ...d, received: !detail.received } : d,
                        ),
                      detail.received ? "已撤销领取标记" : "已确认领取本息",
                    )
                  )
                    setDetail(null);
                }}
              >
                <IconCheck size={18} />
                {detail.received ? "撤销已领取标记" : "确认已领取本息"}
              </button>
            )}
            <p className="secondary">领取标记不会删除存单，历史收益仍保留。</p>
          </>
        )}
      </Modal>
      <Modal
        opened={!!remove}
        onClose={() => !busy && setRemove(null)}
        title="删除这张存单？"
        centered
      >
        <p>“{remove?.name}”及其收益记录将从本机删除。建议先导出备份。</p>
        <div className="button-row">
          <button className="secondary-button" disabled={busy} onClick={() => setRemove(null)}>
            保留存单
          </button>
          <button
            className="danger-button"
            disabled={busy}
            onClick={async () => {
              if (
                remove &&
                (await mutate((rows) => rows.filter((d) => d.id !== remove.id), "存单已删除"))
              )
                setRemove(null);
            }}
          >
            确认删除
          </button>
        </div>
      </Modal>
      <Modal
        opened={!!restore}
        onClose={() => !busy && setRestore(null)}
        title="确认恢复备份"
        centered
      >
        {restore && (
          <>
            <p>
              备份包含 <strong>{restore.deposits.length} 张存单</strong>，生成于{" "}
              {new Date(restore.exportedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}
              。
            </p>
            <div className="notice">
              恢复将替换当前设备的 {list.length} 张存单。恢复前可先导出当前数据。
            </div>
            <div className="restore-preview">
              {restore.deposits.slice(0, 5).map((d) => (
                <div key={d.id}>
                  {d.bank} · {d.name}
                  <strong>¥{money(decimal(d.principal))}</strong>
                </div>
              ))}
            </div>
            <div className="button-row">
              <button className="secondary-button" disabled={busy} onClick={exportBackup}>
                先备份当前数据
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  if (await mutate(() => restore.deposits, "备份已恢复到本机")) setRestore(null);
                }}
              >
                确认替换并恢复
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
function SelectControl({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
}) {
  return (
    <span className="select-wrap">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) =>
          typeof o === "string" ? (
            <option key={o}>{o}</option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
      <IconChevronDown size={16} />
    </span>
  );
}
function InterestChart({ data }: { data: { month: string; interest: number; year: string }[] }) {
  return (
    <div className="interest-chart" role="img" aria-label="最近六个月整月估算计提走势图">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 20, right: 8, bottom: 4, left: -12 }}>
          <defs>
            <linearGradient id="interest-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#25896f" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#25896f" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#edf0ef" strokeDasharray="4 4" />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#7c8983", fontSize: 13 }}
            dy={12}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#7c8983", fontSize: 12 }}
            tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : String(v))}
          />
          <Tooltip
            formatter={(v: number) => [`¥${v.toFixed(2)}`, "估算计提"]}
            labelFormatter={(_label, payload) =>
              payload?.[0] ? `${payload[0].payload.year}年 ${payload[0].payload.month}` : ""
            }
            contentStyle={{ borderRadius: 12, border: "1px solid #e4eae7", fontSize: 14 }}
          />
          <Area
            type="monotone"
            dataKey="interest"
            stroke="#23846a"
            strokeWidth={2.5}
            fill="url(#interest-fill)"
            activeDot={{ r: 5, stroke: "white", strokeWidth: 3 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
function DepositEditor({
  initial,
  banks,
  busy,
  date,
  onSave,
  onCancel,
}: {
  initial: Deposit | null;
  banks: string[];
  busy: boolean;
  date: string;
  onSave: (d: Deposit) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? ""),
    [bank, setBank] = useState(initial?.bank ?? "");
  const [principal, setPrincipal] = useState(initial?.principal ?? ""),
    [rate, setRate] = useState(initial?.rate ?? "");
  const [start, setStart] = useState(initial?.start ?? date),
    [term, setTerm] = useState(String(initial?.term ?? 12)),
    [unit, setUnit] = useState<Deposit["unit"]>(initial?.unit ?? "months");
  const [end, setEnd] = useState(initial?.end ?? endOfTerm(date, 12, "months")),
    [agreed, setAgreed] = useState(initial?.agreedInterest ?? ""),
    [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  function updateTerm(s: string, t: string, u: Deposit["unit"]) {
    setStart(s);
    setTerm(t);
    setUnit(u);
    setEnd(endOfTerm(s, Number(t), u));
  }
  function record(): Deposit {
    return validateDeposit({
      id: initial?.id ?? crypto.randomUUID(),
      name,
      bank,
      principal,
      rate,
      start,
      end,
      term: Number(term),
      unit,
      agreedInterest: agreed.trim() === "" ? null : agreed.trim(),
      received: initial?.received && end <= date ? true : false,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    });
  }
  let preview: bigint | null = null;
  try {
    preview = interestFen(record());
  } catch {
    /* Preview only after valid input. */
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || submitting) return;
    setError("");
    try {
      const d = record();
      setSubmitting(true);
      await onSave(d);
    } catch (err) {
      setError(msg(err));
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="deposit-form">
      <p className="secondary form-intro">人民币 · 固定利率 · 到期一次还本付息</p>
      <div className="form-grid">
        <label>
          存单名称
          <input
            required
            maxLength={80}
            value={name}
            placeholder="例如：三年定期存款"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          存款银行
          <input
            required
            maxLength={80}
            list="bank-options"
            value={bank}
            placeholder="选择或输入银行"
            onChange={(e) => setBank(e.target.value)}
          />
          <datalist id="bank-options">
            {[
              ...new Set([
                ...banks,
                "工商银行",
                "建设银行",
                "农业银行",
                "中国银行",
                "招商银行",
                "邮储银行",
                "交通银行",
              ]),
            ].map((b) => (
              <option key={b}>{b}</option>
            ))}
          </datalist>
        </label>
        <label>
          本金（元）
          <input
            required
            inputMode="decimal"
            value={principal}
            placeholder="例如：100000"
            onChange={(e) => setPrincipal(e.target.value.trim())}
          />
        </label>
        <label>
          年利率（%）
          <input
            required
            inputMode="decimal"
            value={rate}
            placeholder="例如：2.15"
            onChange={(e) => setRate(e.target.value.trim())}
          />
        </label>
        <label>
          起息日
          <input
            required
            type="date"
            min="1900-01-01"
            max="2200-12-31"
            value={start}
            onChange={(e) => updateTerm(e.target.value, term, unit)}
          />
        </label>
        <label>
          存期
          <div className="term-input">
            <input
              required
              inputMode="numeric"
              value={term}
              onChange={(e) => updateTerm(start, e.target.value, unit)}
              aria-label="存期数值"
            />
            <SelectControl
              label="存期单位"
              value={unit}
              onChange={(v) => updateTerm(start, term, v as Deposit["unit"])}
              options={[
                { value: "months", label: "个月" },
                { value: "days", label: "天" },
              ]}
            />
          </div>
        </label>
        <label>
          到期日
          <input
            required
            type="date"
            value={end}
            min={start ? plusDays(start, 1) : undefined}
            max="2200-12-31"
            onChange={(e) => {
              setEnd(e.target.value);
              if (unit === "days" && start && e.target.value)
                setTerm(String(days(start, e.target.value)));
            }}
          />
        </label>
        <label>
          银行约定到期利息（元）
          <input
            inputMode="decimal"
            value={agreed}
            placeholder="可选，填写后优先采用"
            onChange={(e) => setAgreed(e.target.value.trim())}
          />
        </label>
      </div>
      <p className="secondary">
        整月期限自动计算到期日；修改到期日后，请填入银行约定利息，或改用按天存期。
      </p>
      <div className="form-preview">
        <span>
          预计整期利息<strong>{preview === null ? "待填写" : `¥${money(preview)}`}</strong>
        </span>
        <IconTrendingUp size={27} stroke={1.5} />
      </div>
      {error && (
        <p className="form-error" role="alert">
          <IconX size={17} />
          {error}
        </p>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy || submitting}
          onClick={onCancel}
        >
          取消
        </button>
        <button className="primary" disabled={busy || submitting} type="submit">
          {busy || submitting ? "保存中…" : "保存存单"}
        </button>
      </div>
    </form>
  );
}
