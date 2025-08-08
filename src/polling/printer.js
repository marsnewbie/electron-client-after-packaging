const fs = require('fs');
const path = require('path');

const CURRENCY = "$";

let config;
try {
  // 优先读取 asar 外部
  const configPath = path.join(process.resourcesPath, 'src/polling/config.json');
  if (fs.existsSync(configPath)) {
    config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  } else {
    // fallback: asar 内部
    config = require('./config.json');
  }
} catch (e) {
  console.error('Failed to load config.json:', e);
  config = {};
}

const parseNotesFromBracket = (notesStr = "") => {
  const matches = notesStr.match(/\([^\)]+\)/g) || [];
  return matches.map(n => n.replace(/[()]/g, "").trim());
};

// 获取可用打印机列表（通过 IPC 调用主进程）
const getAvailablePrinters = () => {
  try {
    // 这里需要通过 IPC 调用主进程的打印功能
    // 暂时返回空数组，实际实现会在主进程中
    console.log("[Printer] Getting printer list (needs main process support)");
    return [];
  } catch (err) {
    console.error("❌ 获取打印机列表失败:", err.message);
    return [];
  }
};

// 获取默认打印机（通过 IPC 调用主进程）
const getDefaultPrinter = () => {
  try {
    // 这里需要通过 IPC 调用主进程的打印功能
    console.log("[Printer] Getting default printer (needs main process support)");
    return null;
  } catch (err) {
    console.error("❌ 获取默认打印机失败:", err.message);
    return null;
  }
};

const printOrder = (raw) => {
  const order = {
    store_name: raw.store_name || "Takeaway Order",
    order_type: raw.order_type || "-",
    first_name: raw.first_name || "-",
    delivery_address: raw.delivery_address || "-",
    postcode: raw.postcode || "-",
    subtotal: raw.subtotal || raw.subtotal_amount || "0.00",
    delivery_fee: raw.delivery_fee || "0.00",
    total: raw.total || raw.total_amount || "0.00",
    note: raw.note || raw.order_note || "",
    from_number: raw.from_number || "-",
    call_summary: raw.call_summary || raw.detailed_call_summary || "",
    menu_summary: raw.menu_summary || "",
    menu_notes: raw.menu_items_with_notes || ""
  };

  const line = "------------------------------";
  const receiptWidth = 32;
  const priceColumnStart = 26;

  const center = (text) => {
    const pad = Math.floor((receiptWidth - text.length) / 2);
    return " ".repeat(Math.max(pad, 0)) + text;
  };

  const rightAlign = (label, value) => {
    const gap = receiptWidth - label.length - value.length;
    return label + " ".repeat(Math.max(gap, 1)) + value;
  };

  // ✅ 控制台模拟打印（调试用）
  console.log("\n" + line);
  console.log(center(order.store_name.toUpperCase()));
  console.log(line);
  console.log("ORDER TYPE : " + order.order_type);
  console.log("CUSTOMER   : " + order.first_name);

  if (order.order_type === "delivery") {
    console.log("\nDELIVERY TO:");
    console.log(order.delivery_address);
    console.log(order.postcode);
  }

  console.log("\nITEMS:");
  const items = String(raw.menu_items || "").split(",").map(i => i.trim());
  const qtys = String(raw.quantities || "").split(",").map(q => q.trim());
  const prices = String(raw.item_prices || "").split(",").map(p => p.trim());
  const optionPrices = String(raw.item_options_price || "").split(";").map(p => p.trim());
  const notesList = parseNotesFromBracket(order.menu_notes);

  for (let i = 0; i < items.length; i++) {
    const name = items[i] || "-";
    const qty = qtys[i] || "1";
    const price = prices[i] || "0.00";
    const optNote = notesList[i] || "";
    const optPrice = optionPrices[i] || "0.00";

    const line1 = `- ${name}`.padEnd(priceColumnStart) + `x${qty}  ${CURRENCY}${price}`;
    console.log(line1);

    if (optNote) {
      const line2 = `  (${optNote})`.padEnd(priceColumnStart) + `  ${CURRENCY}${optPrice}`;
      console.log(line2);
    }
  }

  console.log("\n" + line);
  console.log(rightAlign("Subtotal     :", CURRENCY + order.subtotal));
  console.log(rightAlign("Delivery Fee :", CURRENCY + order.delivery_fee));
  console.log(rightAlign("TOTAL        :", CURRENCY + order.total));
  console.log(line);

  if (order.note) {
    console.log("\nNOTE:\n" + order.note);
  }

  console.log("\n📞 From: " + order.from_number);

  if (order.call_summary) {
    console.log("[Order] Summary:\n" + order.call_summary);
  }

  if (order.menu_summary) {
    console.log("[Order] Menu Summary:\n" + order.menu_summary);
  }

  console.log(line + "\n");

  // ✅ 构建打印内容
  let printContent = "";
  printContent += line + "\n";
  printContent += center(order.store_name.toUpperCase()) + "\n";
  printContent += line + "\n";
  printContent += "ORDER TYPE : " + order.order_type + "\n";
  printContent += "CUSTOMER   : " + order.first_name + "\n";

  if (order.order_type === "delivery") {
    printContent += "\nDELIVERY TO:\n";
    printContent += order.delivery_address + "\n";
    printContent += order.postcode + "\n";
  }

  printContent += "\nITEMS:\n";
  for (let i = 0; i < items.length; i++) {
    const name = items[i] || "-";
    const qty = qtys[i] || "1";
    const price = prices[i] || "0.00";
    const optNote = notesList[i] || "";
    const optPrice = optionPrices[i] || "0.00";

    const line1 = `- ${name}`.padEnd(priceColumnStart) + `x${qty}  ${CURRENCY}${price}`;
    printContent += line1 + "\n";

    if (optNote) {
      const line2 = `  (${optNote})`.padEnd(priceColumnStart) + `  ${CURRENCY}${optPrice}`;
      printContent += line2 + "\n";
    }
  }

  printContent += line + "\n";
  printContent += rightAlign("Subtotal     :", CURRENCY + order.subtotal) + "\n";
  printContent += rightAlign("Delivery Fee :", CURRENCY + order.delivery_fee) + "\n";
  printContent += rightAlign("TOTAL        :", CURRENCY + order.total) + "\n";
  printContent += line + "\n";

  if (order.note) {
    printContent += "NOTE:\n" + order.note + "\n";
  }

  printContent += "From: " + order.from_number + "\n";

  if (order.call_summary) {
    printContent += "Summary:\n" + order.call_summary + "\n";
  }

  if (order.menu_summary) {
    printContent += "Menu Summary:\n" + order.menu_summary + "\n";
  }

  printContent += line + "\n";

  // ✅ 通过 IPC 发送打印请求到主进程
  try {
    console.log("[Print] Preparing to print order:", order.id);
    console.log("📄 打印内容长度:", printContent.length, "字符");
    
    // 暂时在控制台显示打印内容
    console.log("[Print] Content preview:");
    console.log(printContent);
    
    // 注意：实际的打印功能现在在主进程中实现
    // 当收到新订单时，会自动触发打印
    console.log("✅ 打印内容已准备就绪，等待主进程处理");
    
  } catch (err) {
    console.error("🖨️ 打印失败:", err.message);
  }
};

module.exports = { printOrder, getAvailablePrinters, getDefaultPrinter };
