const fs = require("fs");
const path = require("path");

function saveOrderLog(store, orderData) {
  const date = new Date().toISOString().split("T")[0]; // e.g. 2025-07-17

  // ✅ 使用当前工作目录，不依赖 __dirname 路径
  const folderPath = path.join(process.cwd(), "logs", store, date);

  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const fileName = `${timestamp}.json`;
  const filePath = path.join(folderPath, fileName);

  fs.writeFileSync(filePath, JSON.stringify(orderData, null, 2), "utf-8");
  console.log(`📝 Order saved to logs: ${fileName}`);
}

module.exports = { saveOrderLog };
