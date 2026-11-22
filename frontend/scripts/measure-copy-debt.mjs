import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const VI_CHAR_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out.sort();
}

export function measureCopyDebt(frontendSrcDir) {
  const files = walk(frontendSrcDir);
  const byFile = [];
  let total = 0;

  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    let count = 0;
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("{/*")) {
        continue;
      }
      if (VI_CHAR_RE.test(line)) {
        count++;
      }
    }
    if (count > 0) {
      total += count;
      byFile.push({
        file: path.relative(frontendSrcDir, file),
        count,
      });
    }
  }

  return { total, byFile };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendSrc = path.resolve(__dirname, "../src");
  const { total, byFile } = measureCopyDebt(frontendSrc);
  for (const item of byFile) {
    console.log(`${item.file}: ${item.count}`);
  }
  console.log(`TOTAL: ${total}`);
}
