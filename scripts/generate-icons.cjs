// Usage: node scripts/generate-icons.cjs <absolute path to sharp>
const fs = require("node:fs");
const sharp = require(process.argv[2] || "sharp");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#174e3c"/><rect x="124" y="139" width="264" height="234" rx="32" fill="#f3f6df"/><path d="M160 191h116M160 223h76" stroke="#739572" stroke-width="16" stroke-linecap="round"/><path d="M278 296c-44-60 6-116 68-113 5 65-18 108-68 113Z" fill="#9bb581"/><path d="m257 330 63-105" stroke="#174e3c" stroke-width="13" stroke-linecap="round"/><path d="M161 309h45M161 338h72" stroke="#739572" stroke-width="13" stroke-linecap="round"/></svg>`;
fs.writeFileSync("public/favicon.svg", svg);
Promise.all(
  [192, 512, 180].map((size) =>
    sharp(Buffer.from(svg))
      .resize(size)
      .png()
      .toFile(`public/${size === 180 ? "apple-touch-icon" : `icon-${size}`}.png`),
  ),
).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
