import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#C8102E"/>
  <rect x="86" y="168" width="340" height="196" rx="28" fill="#F5C518"/>
  <circle cx="176" cy="168" r="46" fill="#F5C518"/>
  <circle cx="256" cy="168" r="46" fill="#F5C518"/>
  <circle cx="336" cy="168" r="46" fill="#F5C518"/>
  <circle cx="176" cy="168" r="22" fill="#C8102E"/>
  <circle cx="256" cy="168" r="22" fill="#C8102E"/>
  <circle cx="336" cy="168" r="22" fill="#C8102E"/>
</svg>`;

await mkdir("public/icons", { recursive: true });
const image = sharp(Buffer.from(svg));
await image.clone().resize(192, 192).png().toFile("public/icons/icon-192.png");
await image.clone().resize(512, 512).png().toFile("public/icons/icon-512.png");
await image.clone().resize(180, 180).png().toFile("public/icons/apple-touch-icon.png");
await image.clone().resize(32, 32).png().toFile("src/app/icon.png");
console.log("icons written");
