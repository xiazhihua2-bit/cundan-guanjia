"""Publish this local-first app through GitHub Contents API, without git push.

The token is read only into memory. Usage:
  python scripts/deploy-github.py --token-file ABSOLUTE_PATH --mode inspect
  python scripts/deploy-github.py --token-file ABSOLUTE_PATH --mode create
  python scripts/deploy-github.py --token-file ABSOLUTE_PATH --mode upload
  python scripts/deploy-github.py --token-file ABSOLUTE_PATH --mode status
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = ROOT.parent
STATE = WORKSPACE / "outputs" / "github-deployment.json"
EXPECTED_OWNER = "xiazhihua2-bit"
TOKEN = ""


def api(method, endpoint, data=None, expected=(200,)):
    payload = None if data is None else json.dumps(data, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request("https://api.github.com" + endpoint, data=payload, method=method,
        headers={"Authorization": "Bearer " + TOKEN, "Accept": "application/vnd.github+json",
                 "Content-Type": "application/json", "User-Agent": "cundan-guanjia-deploy"})
    try:
        with urllib.request.urlopen(req, timeout=45) as response:
            status, body = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, body = error.code, error.read()
    result = json.loads(body) if body else {}
    if status not in expected:
        # Report only GitHub's message, never request headers or credentials.
        message = str(result.get("message", "Request failed")).replace(TOKEN, "[redacted]")
        raise RuntimeError(f"GitHub {method} {endpoint}: HTTP {status}: {message}")
    return status, result


def state():
    result = json.loads(STATE.read_text(encoding="utf-8"))
    if result["owner"] != EXPECTED_OWNER or result["repo"] in ("ziyou", "xiji"):
        raise RuntimeError("Deployment target safety check failed")
    return result


def save_state(value):
    STATE.parent.mkdir(exist_ok=True)
    temporary = STATE.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(STATE)


def collect(s):
    # An explicit allowlist keeps local configuration, credentials, caches and user data out.
    files = {}
    for folder in ("src", "public", "scripts"):
        for p in sorted((ROOT / folder).rglob("*")):
            if p.is_file() and not any(part.startswith(".") or part == "__pycache__" for part in p.relative_to(ROOT).parts):
                files[p.relative_to(ROOT).as_posix()] = p.read_bytes()
    for name in ("package.json", "package-lock.json", "index.html", "vite.config.ts", "tsconfig.json", "postcss.config.cjs", "LICENSE", "NOTICE.md"):
        files[name] = (ROOT / name).read_bytes()
    files["README.md"] = (ROOT / "README.local.md").read_bytes()
    files[".gitignore"] = b"node_modules/\ndist/\ndist-github/\n.env\n.env.*\n.token\n*.local\n__pycache__/\n"
    files["AGENTS.md"] = ("# Cundan Guanjia\n\nUse Vite+ through npm scripts. Run npm run check and npm test before changing production code.\n"
        "GitHub Pages uses main:/docs. Build with DEPLOY_BASE=/" + s["repo"] + "/ and upload the build into docs/.\n"
        "Keep credentials and personal deposits out of source and static files. Read README.md for calculation rules.\n").encode()
    build = ROOT / "dist-github"
    if not (build / "index.html").is_file():
        raise RuntimeError("Build dist-github with the selected DEPLOY_BASE before publishing")
    manifest = json.loads((build / "manifest.webmanifest").read_text(encoding="utf-8"))
    if manifest.get("scope") != "/" + s["repo"] + "/":
        raise RuntimeError("Manifest scope does not match the selected repository")
    for p in sorted(build.rglob("*")):
        if p.is_file() and ".openai" not in p.parts:
            files["docs/" + p.relative_to(build).as_posix()] = p.read_bytes()
    files["docs/.nojekyll"] = b""
    for name, content in files.items():
        if TOKEN.encode() in content or re.search(rb"\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b", content):
            raise RuntimeError("Credential found in publish content: " + name)
    return files


def main():
    global TOKEN
    args = argparse.ArgumentParser()
    args.add_argument("--token-file", required=True)
    args.add_argument("--mode", choices=("inspect", "create", "upload", "status"), required=True)
    options = args.parse_args()
    TOKEN = Path(options.token_file).read_text(encoding="utf-8").strip()
    if not TOKEN or "\n" in TOKEN:
        raise RuntimeError("Missing or invalid GitHub credential")
    _, user = api("GET", "/user")
    if user["login"].lower() != EXPECTED_OWNER:
        raise RuntimeError("Authenticated GitHub owner differs from the provided deployment instructions")
    if options.mode == "inspect":
        available = []
        for name in ("cundan-guanjia", "cundan-guanjia-rmb"):
            code, result = api("GET", f"/repos/{EXPECTED_OWNER}/{name}", expected=(200, 404))
            available.append({"name": name, "available": code == 404})
        print(json.dumps({"login": user["login"], "repository_names": available}), flush=True)
        return
    if options.mode == "create":
        if STATE.exists():
            print(json.dumps(state()), flush=True)
            return
        selected = None
        for name in ("cundan-guanjia", "cundan-guanjia-rmb"):
            code, _ = api("GET", f"/repos/{EXPECTED_OWNER}/{name}", expected=(200, 404))
            if code == 404:
                selected = name
                break
        if not selected:
            raise RuntimeError("Both candidate repository names already exist; no repository changed")
        _, repo = api("POST", "/user/repos", {"name": selected, "description": "人民币存单管家：本地保存、每日与月度收益估算、到期管理及备份恢复。", "private": False, "auto_init": False}, expected=(201,))
        s = {"owner": repo["owner"]["login"], "repo": repo["name"], "id": repo["id"], "repository_url": repo["html_url"], "branch": "main"}
        save_state(s)
        print(json.dumps(s), flush=True)
        return
    s = state()
    target = f'/repos/{s["owner"]}/{s["repo"]}'
    _, repository = api("GET", target)
    if repository["id"] != s["id"]:
        raise RuntimeError("Repository identity changed; refusing to publish")
    if options.mode == "upload":
        files = collect(s)
        # Source first, assets before index/SW; activate Pages only after all files are verified.
        order = sorted(files, key=lambda name: (name.startswith("docs/"), name in ("docs/index.html", "docs/sw.js"), name))
        print(json.dumps({"publish_files": len(files), "target": s["repository_url"]}), flush=True)
        for i, name in enumerate(order, 1):
            endpoint = target + "/contents/" + urllib.parse.quote(name, safe="/")
            code, current = api("GET", endpoint + "?ref=main", expected=(200, 404))
            content = files[name]
            remote_bytes = None
            if code == 200 and current.get("encoding") == "base64":
                remote_bytes = base64.b64decode(current.get("content", ""))
            if remote_bytes != content:
                body = {"message": "deploy: " + name, "content": base64.b64encode(content).decode(), "branch": "main"}
                if code == 200:
                    body["sha"] = current["sha"]
                api("PUT", endpoint, body, expected=(200, 201))
                # Stay below GitHub's content-generation secondary rate limit.
                time.sleep(1.1)
            if i % 10 == 0 or i == len(order):
                print(json.dumps({"uploaded": i, "total": len(order), "last_file": name}), flush=True)
        _, tree = api("GET", target + "/git/trees/main?recursive=1")
        remote = {item["path"]: item["sha"] for item in tree["tree"] if item["type"] == "blob"}
        for name, content in files.items():
            blob_id = hashlib.sha1(b"blob " + str(len(content)).encode() + b"\0" + content).hexdigest()
            if remote.get(name) != blob_id:
                raise RuntimeError("Remote content does not match: " + name)
        _, ref = api("GET", target + "/git/ref/heads/main")
        s["commit"] = ref["object"]["sha"]
        code, pages = api("GET", target + "/pages", expected=(200, 404))
        if code == 404:
            _, pages = api("POST", target + "/pages", {"build_type": "legacy", "source": {"branch": "main", "path": "/docs"}}, expected=(201,))
        elif pages.get("source") != {"branch": "main", "path": "/docs"}:
            api("PUT", target + "/pages", {"build_type": "legacy", "source": {"branch": "main", "path": "/docs"}}, expected=(204,))
            _, pages = api("GET", target + "/pages")
        s["site_url"] = pages["html_url"]
        save_state(s)
        print(json.dumps({**s, "verified_files": len(files), "pages_status": pages.get("status")}), flush=True)
        return
    _, pages = api("GET", target + "/pages")
    code, build = api("GET", target + "/pages/builds/latest", expected=(200, 404))
    print(json.dumps({"site_url": pages.get("html_url"), "status": build.get("status", pages.get("status")), "commit": build.get("commit"), "error": build.get("error")}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Deployment error: " + str(error).replace(TOKEN, "[redacted]") if TOKEN else "Deployment error: " + type(error).__name__, flush=True)
        raise SystemExit(1)
