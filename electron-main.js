const { app, BrowserWindow, ipcMain, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const notifier = require('node-notifier');
const play = require('play-sound')(opts = {});
const { v4: uuidv4 } = require('uuid');
const { execSync } = require('child_process');

// ✅ 引入 fetcher 中的轮询和订单 API
const {
  startPolling,
  getLatestOrder,
  getLatestOrders,
  addOrderToHistory, // ✅ 新增此方法用于 mock 注入
} = require("./src/polling/fetcher");

// 顶部只require一次fetcher
const fetcher = require('./src/polling/fetcher');

// ✅ 企业级打印机配置管理
const PRINTER_CONFIG_FILE = path.join(__dirname, 'printer-config.json');

// 读取打印机配置
function loadPrinterConfig() {
  try {
    if (fs.existsSync(PRINTER_CONFIG_FILE)) {
      const config = JSON.parse(fs.readFileSync(PRINTER_CONFIG_FILE, 'utf8'));
      console.log("[Config] Loading printer config:", config);
      return config;
    }
  } catch (err) {
    console.error("❌ Failed to load printer config:", err);
  }
  return { defaultPrinter: null, preferredPrinters: [] };
}

// 保存打印机配置
function savePrinterConfig(config) {
  try {
    fs.writeFileSync(PRINTER_CONFIG_FILE, JSON.stringify(config, null, 2));
    console.log("[Config] Saving printer config:", config);
  } catch (err) {
    console.error("❌ Failed to save printer config:", err);
  }
}

// 获取推荐的打印机 - 优先XP-80
function getRecommendedPrinter(printers) {
  const config = loadPrinterConfig();
  
  // 1. 优先使用已保存的默认打印机
  if (config.defaultPrinter) {
    const savedPrinter = printers.find(p => p.name === config.defaultPrinter);
    if (savedPrinter) {
      console.log("[Printer] Using saved default printer:", config.defaultPrinter);
      return savedPrinter.name;
    }
  }
  
  // 2. 优先使用XP-80（因为测试成功）
  const xp80 = printers.find(p => 
    p.name.toLowerCase().includes('xp-80') ||
    p.name.toLowerCase().includes('xp80')
  );
  
  if (xp80) {
    console.log("[Printer] Found XP-80 printer:", xp80.name);
    return xp80.name;
  }
  
  // 3. 其次使用XP-365B
  const xp365b = printers.find(p => 
    p.name.toLowerCase().includes('xp-365b') ||
    p.name.toLowerCase().includes('xp365b')
  );
  
  if (xp365b) {
    console.log("[Printer] Found XP-365B printer:", xp365b.name);
    return xp365b.name;
  }
  
  // 4. 其他热敏打印机
  const thermalPrinters = printers.filter(p => 
    p.name.toLowerCase().includes('xprinter') ||
    p.name.toLowerCase().includes('thermal') ||
    p.name.toLowerCase().includes('receipt') ||
    p.name.toLowerCase().includes('pos')
  );
  
  if (thermalPrinters.length > 0) {
    console.log("[Printer] Found thermal printer:", thermalPrinters[0].name);
    return thermalPrinters[0].name;
  }
  
  // 5. 使用第一个可用打印机
  if (printers.length > 0) {
    console.log("[Printer] Using first available printer:", printers[0].name);
    return printers[0].name;
  }
  
  return null;
}

// 用于跟踪上次打印的订单
let lastPrintedOrderId = null;

let mainWindow;

function createWindow() {
  const preloadPath = path.join(__dirname, 'preload.js');
  console.log("✅ Actual preload path used:", preloadPath);

  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    autoHideMenuBar: true, // Hide menu bar
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // 判断环境，开发用 dev server，生产用本地文件
  if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    const prodIndex = path.join(process.resourcesPath, 'dist/index.html');
    mainWindow.loadFile(prodIndex);
  }
  // mainWindow.webContents.openDevTools(); // Optional, 启动时不自动打开
}

app.whenReady().then(() => {
  createWindow();

  // ✅ Start polling (fetcher internally maintains latestOrders)
  startPolling();

  // ✅ Start auto-print check
  startAutoPrintCheck();

  // ✅ Remove mock order injection to avoid auto-printing on startup
  // setTimeout(() => {
  //   const mockOrder = {
  //     id: "test001",
  //     first_name: "Tester",
  //     phone_number: "+64000000000",
  //     total_amount: "12.99",
  //     created_at: new Date().toLocaleString(),
  //   };
  //   addOrderToHistory(mockOrder);
  //   console.log("[Debug] Injected mock order into history:", mockOrder);
  // }, 3000);

  notifier.notify({
    title: 'Order Assistant',
    message: 'Desktop app started successfully.',
    sound: true,
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ✅ UI get latest order
ipcMain.handle('get-latest-order', () => {
  return getLatestOrder();
});

// ✅ UI get history orders (array)
ipcMain.handle('get-latest-orders', () => {
  return getLatestOrders(); // ⚠️ Ensure fetcher.js exposes this method
});

// ✅ Get available printer list
ipcMain.handle('get-printers', async () => {
  try {
    // 跨平台获取打印机列表
    const printers = await webContents.getAllWebContents()[0].getPrintersAsync();
    // 只保留部分字段，isOnline 兼容性处理
    const printersWithStatus = printers.map(p => ({
      ...p,
      isOnline: p.hasOwnProperty('isOnline') ? p.isOnline : true // mac/windows/linux 兼容
    }));
    const defaultPrinter = printersWithStatus.find(p => p.isDefault) ? printersWithStatus.find(p => p.isDefault).name : (printersWithStatus[0]?.name || null);
    return {
      printers: printersWithStatus,
      defaultPrinter: defaultPrinter
    };
  } catch (err) {
    return { printers: [], defaultPrinter: null };
  }
});

// ✅ Printer config management IPC handler
ipcMain.handle('get-printer-config', async () => {
  try {
    const config = loadPrinterConfig();
    const printers = await webContents.getAllWebContents()[0].getPrintersAsync();
    const recommendedPrinter = getRecommendedPrinter(printers);
    
    return {
      success: true,
      config,
      printers,
      recommendedPrinter
    };
  } catch (err) {
    console.error("❌ Failed to get printer config:", err);
    return { success: false, message: err.message };
  }
});

ipcMain.handle('save-printer-config', async (event, config) => {
  try {
    savePrinterConfig(config);
    return { success: true, message: "Printer config saved" };
  } catch (err) {
    console.error("❌ Failed to save printer config:", err);
    return { success: false, message: err.message };
  }
});

// ✅ Manual print function (show dialog)
ipcMain.handle('print-content', async (event, printData) => {
  try {
    const { content, printerName } = printData;
    
    console.log("[Manual Print] Starting print to:", printerName || "default printer");
    console.log("[Manual Print] Content length:", content ? content.length : 0);
    console.log("[Manual Print] Content preview:", content ? content.substring(0, 200) + "..." : "no content");
    
    // Create print window
    console.log("[Manual Print] Creating print window...");
    const printWindow = new BrowserWindow({
      show: true, // Show window so user can see it
      width: 800,
      height: 600,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });
    console.log("[Manual Print] Print window created successfully");

    // Load print content
    console.log("[Manual Print] Loading print content...");
    const htmlContent = createPrintHTML(content);
    console.log("[Manual Print] HTML content length:", htmlContent.length);
    console.log("[Manual Print] HTML content preview:", htmlContent.substring(0, 300) + "...");
    
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    console.log("[Manual Print] Print content loaded");

    // Execute print - show print dialog
    const printOptions = {
      silent: false, // Show print dialog
      printBackground: false,
      color: false,
      landscape: false,
      pagesPerSheet: 1,
      collate: false,
      copies: 1,
      pageSize: 'A4', // Use standard A4 size
      margins: {
        marginType: 'printableArea'
      }
    };

    // If printer name is specified, add to options
    if (printerName) {
      printOptions.deviceName = printerName;
    }

    console.log("[Manual Print] Print options:", JSON.stringify(printOptions, null, 2));
    
    console.log("[Manual Print] Starting print execution...");
    
    // Wait for page to fully load
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Execute print
    const result = await printWindow.webContents.print(printOptions);
    console.log("[Manual Print] Print execution completed");
    console.log("[Manual Print] Print result:", JSON.stringify(result, null, 2));
    
    // Wait for print to complete before closing window
    await new Promise(resolve => setTimeout(resolve, 3000));
    console.log("[Manual Print] Preparing to close print window");
    printWindow.close();
    
    if (result && result.success) {
      console.log("[Manual Print] Print successful");
      return { success: true, message: "Print successful" };
    } else {
      const reason = result ? result.reason : "Unknown error";
      console.error("[Manual Print] Print failed:", reason);
      return { success: false, message: "Print failed: " + reason };
    }
    
  } catch (err) {
    console.error("[Manual Print] Print exception:", err);
    console.error("[Manual Print] Exception stack:", err.stack);
    return { success: false, message: "Print exception: " + err.message };
  }
});

// ✅ Trigger actions (like print)
ipcMain.on('trigger-action', async (event, action) => {
      console.log("[Action] Received action request:", action);
  
  if (action.type === "print") {
    try {
      // Find the corresponding order based on orderId
      const orders = getLatestOrders();
      const order = orders.find(o => o.id === action.orderId);
      
      if (order) {
        console.log("[Print] Starting to print order:", order.id);
        
        // Build print content
        const printContent = buildPrintContent(order);
        
        // Get printer list, support manual selection
        let targetPrinter = null;
        if (action.printerName) {
          // If printer name is specified, use directly
          targetPrinter = action.printerName;
          console.log("[Printer] Using manually selected printer:", targetPrinter);
        } else {
          // Auto-select printer
          try {
            const printers = await webContents.getAllWebContents()[0].getPrintersAsync();
            // Prioritize XP-365B, if not found, use other Xprinters
            let xprinter = printers.find(p => p.name.includes('XP-365B') || p.name.includes('XP365B'));
            if (!xprinter) {
              xprinter = printers.find(p => 
                p.name.toLowerCase().includes('xprinter') || 
                p.name.toLowerCase().includes('xp-80') ||
                p.description?.toLowerCase().includes('xprinter')
              );
            }
            if (xprinter) {
              targetPrinter = xprinter.name;
              console.log("[Printer] Using auto-selected printer:", targetPrinter);
            } else if (printers.length > 0) {
              targetPrinter = printers[0].name;
              console.log("[Printer] Using first available printer:", targetPrinter);
            }
          } catch (err) {
            console.warn("⚠️ Cannot get printer list, will show print dialog");
          }
        }
        
        // Use manual print (show dialog)
        const result = await tryDialogPrint(printContent, targetPrinter);
        
        event.reply('action-result', result);
      } else {
        console.error("❌ Order not found:", action.orderId);
        event.reply('action-result', { success: false, message: 'Specified order not found' });
      }
    } catch (err) {
      console.error("❌ Print failed:", err);
      event.reply('action-result', { success: false, message: 'Print failed: ' + err.message });
    }
  }
});

// ✅ Direct print content function
async function printContentDirect(content, printerName) {
  try {
    console.log("🖨️ Starting print to:", printerName || "default printer");
    
    // Create print window
    console.log("🖨️ [Auto Print] Creating print window...");
    const printWindow = new BrowserWindow({
      show: true, // Show window for debugging
      width: 800,
      height: 600,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });
    console.log("🖨️ [Auto Print] Print window created successfully");

    // Load print content
    console.log("🖨️ [Auto Print] Starting to load print content...");
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Print Order</title>
        <style>
          body {
            font-family: 'Courier New', monospace;
            font-size: 10px;
            line-height: 1.0;
            margin: 0;
            padding: 5px;
            white-space: pre;
            word-wrap: normal;
            width: 80mm;
            max-width: 80mm;
          }
          .receipt {
            width: 80mm;
            max-width: 80mm;
            overflow: hidden;
          }
        </style>
      </head>
      <body>
        <div class="receipt">
          ${content.replace(/\n/g, '<br>')}
        </div>
      </body>
      </html>
    `;
    console.log("🖨️ [Auto Print] HTML content length:", htmlContent.length);
    console.log("🖨️ [Auto Print] HTML content preview:", htmlContent.substring(0, 300) + "...");
    
    await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    console.log("🖨️ [Auto Print] Print content loaded");

    // Execute print - enterprise settings, show print dialog
    const printOptions = {
      silent: false, // Show print dialog, let merchant choose printer
      printBackground: false,
      color: false,
      landscape: false,
      pagesPerSheet: 1,
      collate: false,
      copies: 1
    };

    // If printer name is specified, add to options
    if (printerName) {
      printOptions.deviceName = printerName;
    }

    console.log("🖨️ [Auto Print] Starting print execution...");
    
    let result = null;
    
    // Wait for page to fully load
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Directly try to print, without PDF
    try {
      result = await printWindow.webContents.print(printOptions);
      console.log("🖨️ [Auto Print] Print execution completed");
      console.log("🖨️ [Auto Print] Print result:", JSON.stringify(result, null, 2));
    } catch (printErr) {
      console.error("❌ [Auto Print] Print failed:", printErr);
      result = { success: false, reason: printErr.message };
    }
    
    // Wait for print to complete before closing window
    await new Promise(resolve => setTimeout(resolve, 2000));
    console.log("🖨️ [Auto Print] Preparing to close print window");
    printWindow.close();
    
    if (result && result.success) {
      console.log("✅ Print successful");
      return { success: true, message: "Print successful" };
    } else {
      const reason = result ? result.reason : "Unknown error";
      console.error("❌ [Auto Print] Print failed:", reason);
      console.error("❌ [Auto Print] Full result object:", JSON.stringify(result, null, 2));
      return { success: false, message: "Print failed: " + reason };
    }
    
  } catch (err) {
    console.error("❌ [Auto Print] Print exception:", err);
    console.error("❌ [Auto Print] Exception stack:", err.stack);
    return { success: false, message: "Print exception: " + err.message };
  }
}

// ✅ Auto-print check function - only print when there is a new order
let isPrinting = false; // Prevent duplicate printing
let lastOrderCount = 0; // Record order count during last check
let initialized = false; // Mark if initialized

function startAutoPrintCheck() {
  setInterval(async () => {
    try {
      // If printing, skip this check
      if (isPrinting) {
        return;
      }

      const orders = getLatestOrders();
      const currentOrderCount = orders.length;
      
      // On first run, only record order count, do not print
      if (!initialized) {
        lastOrderCount = currentOrderCount;
        initialized = true;
        console.log("[AutoPrint] Initialized with", currentOrderCount, "orders");
        return;
      }
      
      // Only consider it a new order if the order count increases
      if (currentOrderCount > lastOrderCount) {
        const newOrder = orders[0]; // Latest order
        
        console.log("[AutoPrint] New order detected, preparing to print:", newOrder.id);
        
        // Set print status
        isPrinting = true;
        
        try {
          // Build print content
          const printContent = buildPrintContent(newOrder);
          
          // Get recommended printer (enterprise logic)
          let targetPrinter = null;
          try {
            const printers = await webContents.getAllWebContents()[0].getPrintersAsync();
            targetPrinter = getRecommendedPrinter(printers);
            
            if (targetPrinter) {
              console.log("[AutoPrint] Recommended printer:", targetPrinter);
            } else {
              console.warn("[AutoPrint] No recommended printer found, will show dialog");
            }
          } catch (err) {
            console.warn("[AutoPrint] Cannot get printer list, will show dialog");
          }
          
                  // Use the same logic as manual print
        const result = await tryDialogPrint(printContent, targetPrinter);
          if (result.success) {
            console.log("[AutoPrint] Auto print success:", newOrder.id);
          } else {
            console.error("[AutoPrint] Auto print failed:", result.message);
          }
        } finally {
          // Reset print status
          isPrinting = false;
        }
      }
      
      // Update order count
      lastOrderCount = currentOrderCount;
      
    } catch (err) {
      console.error("[AutoPrint] Auto print check failed:", err);
      isPrinting = false;
    }
  }, 10000); // Check every 10 seconds
}

// ✅ Helper function to build print content - optimized width
function buildPrintContent(order) {
  const CURRENCY = "$";
  const line = "--------------------------------";
  const receiptWidth = 26; // Further reduce width to ensure price is not truncated
  const priceColumnStart = 18; // Adjust price column position to give more space

  const center = (text) => {
    const pad = Math.floor((receiptWidth - text.length) / 2);
    return " ".repeat(Math.max(pad, 0)) + text;
  };

  const rightAlign = (label, value) => {
    const gap = receiptWidth - label.length - value.length;
    return label + " ".repeat(Math.max(gap, 1)) + value;
  };

  const truncate = (text, maxLength) => {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + "...";
  };

  const wrapText = (text, maxLength) => {
    if (text.length <= maxLength) return text;
    
    const words = text.split(' ');
    const lines = [];
    let currentLine = '';
    
    for (const word of words) {
      if ((currentLine + word).length <= maxLength) {
        currentLine += (currentLine ? ' ' : '') + word;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    }
    
    if (currentLine) lines.push(currentLine);
    return lines.join('\n');
  };

  let printContent = "";
  printContent += line + "\n";
  printContent += center(truncate(order.store_name?.toUpperCase() || "TAKEAWAY ORDER", receiptWidth)) + "\n";
  printContent += line + "\n";
  printContent += "ORDER TYPE: " + truncate(order.order_type || "-", 18) + "\n";
  printContent += "CUSTOMER: " + truncate(order.first_name || "-", 20) + "\n";

  if (order.order_type === "delivery") {
    printContent += "\nDELIVERY TO:\n";
    printContent += truncate(order.delivery_address || "-", receiptWidth) + "\n";
    printContent += truncate(order.postcode || "-", receiptWidth) + "\n";
  }

  printContent += "\nITEMS:\n";
  const items = String(order.menu_items || "").split(",").map(i => i.trim());
  const qtys = String(order.quantities || "").split(",").map(q => q.trim());
  const prices = String(order.item_prices || "").split(",").map(p => p.trim());
  const optionPrices = String(order.item_options_price || "").split(";").map(p => p.trim());
  
  // Parse options (extract from brackets)
  const parseNotesFromBracket = (notesStr = "") => {
    const matches = notesStr.match(/\([^\)]+\)/g) || [];
    return matches.map(n => n.replace(/[()]/g, "").trim());
  };
  const notesList = parseNotesFromBracket(order.menu_items_with_notes || "");

  for (let i = 0; i < items.length; i++) {
    const name = truncate(items[i] || "-", 12); // Further reduce dish name length
    const qty = qtys[i] || "1";
    const price = prices[i] || "0.00";
    const optNote = notesList[i] || "";
    const optPrice = optionPrices[i] || "0.00";

    // Dish name and options displayed on multiple lines to ensure full info
    const itemName = items[i] || "-";
    const itemQty = qtys[i] || "1";
    const itemPrice = prices[i] || "0.00";
    const itemOptNote = notesList[i] || "";
    const itemOptPrice = optionPrices[i] || "0.00";

    // First line: Quantity + Dish Name + Price - Smart line wrapping
    const itemText = `x${itemQty} ${itemName}`;
    const priceText = `${CURRENCY}${parseFloat(itemPrice).toFixed(2)}`;
    
    // Check if dish name is too long, need to wrap
    if (itemText.length > priceColumnStart - 5) {
      // Long dish name: display on two lines
      const wrappedItemName = wrapText(itemName, priceColumnStart - 4);
      const itemLines = wrappedItemName.split('\n');
      
      // First line: Quantity + First part of Dish Name + Price
      const firstLine = `x${itemQty} ${itemLines[0]}`.padEnd(priceColumnStart) + priceText;
      printContent += `<span class="menu-item">${firstLine}</span>\n`;
      
      // Subsequent lines: remaining part of dish name
      for (let k = 1; k < itemLines.length; k++) {
        const continuationLine = `  ${itemLines[k]}`;
        printContent += `<span class="menu-item">${continuationLine}</span>\n`;
      }
    } else {
      // Short dish name: display on one line
      const line1 = itemText.padEnd(priceColumnStart) + priceText;
      printContent += `<span class="menu-item">${line1}</span>\n`;
    }
    
    // Second line: Options (if any)
    if (itemOptNote) {
      // Use wrapText to ensure options are fully displayed, not truncated
      const wrappedOptNote = wrapText(itemOptNote, priceColumnStart - 4);
      const optLines = wrappedOptNote.split('\n');
      
      for (let j = 0; j < optLines.length; j++) {
        const optLine = optLines[j];
                 if (j === 0) {
           // First option line displays price
           const optText = `  (${optLine})`;
           const optPriceText = `${CURRENCY}${parseFloat(itemOptPrice).toFixed(2)}`;
           const line2 = optText.padEnd(priceColumnStart) + optPriceText;
           printContent += `<span class="menu-item">${line2}</span>\n`;
         } else {
          // Subsequent lines only display option content
          const line2 = `  (${optLine})`;
          printContent += `<span class="menu-item">${line2}</span>\n`;
        }
      }
    }
  }

  printContent += line + "\n";
  printContent += rightAlign("Subtotal:", CURRENCY + parseFloat(order.subtotal || "0.00").toFixed(2)) + "\n";
  printContent += rightAlign("Delivery:", CURRENCY + parseFloat(order.delivery_fee || "0.00").toFixed(2)) + "\n";
  const totalLine = "TOTAL:".padEnd(priceColumnStart) + CURRENCY + parseFloat(order.total || order.total_amount || "0.00").toFixed(2);
  printContent += `<span class="menu-item">${totalLine}</span>\n`;
  printContent += line + "\n";

  if (order.note) {
    printContent += "NOTE:\n" + truncate(order.note, receiptWidth) + "\n";
  }

  printContent += "From: " + truncate(order.from_number || "-", 24) + "\n";

  if (order.call_summary) {
    printContent += "Summary:\n" + wrapText(order.call_summary, receiptWidth) + "\n";
  }

  if (order.menu_summary) {
    printContent += "Menu Summary:\n";
    // Smart line wrapping for Menu Summary to avoid truncation
    const summaryLines = wrapText(order.menu_summary, receiptWidth - 2);
    printContent += `<span class="menu-summary">${summaryLines}</span>\n`;
  }

  printContent += line + "\n";

  return printContent;
}

// ✅ Enterprise multi-strategy print function - auto-print version (silent)
async function enterprisePrint(content, printerName) {
      console.log("[Enterprise Print] Starting multi-strategy printing...");
    console.log("[Enterprise Print] Target printer:", printerName);
  
  // Strategy 1: Directly print to specified printer (priority strategy)
  try {
    const result1 = await tryDirectPrint(content, printerName);
    if (result1.success) {
      console.log("[Enterprise Print] Strategy 1 success");
      return result1;
    }
  } catch (err) {
    console.warn("[Enterprise Print] Strategy 1 failed:", err.message);
  }
  
  // Strategy 2: Try to use default printer
  try {
    const result2 = await tryDirectPrint(content, null);
    if (result2.success) {
      console.log("[Enterprise Print] Strategy 2 success");
      return result2;
    }
  } catch (err) {
    console.warn("[Enterprise Print] Strategy 2 failed:", err.message);
  }
  
  // Strategy 3: Try to generate PDF and then print
  try {
    const result3 = await tryPDFPrint(content, printerName);
    if (result3.success) {
      console.log("[Enterprise Print] Strategy 3 success");
      return result3;
    }
  } catch (err) {
    console.warn("[Enterprise Print] Strategy 3 failed:", err.message);
  }
  
  console.error("[Enterprise Print] All strategies failed");
  return { success: false, message: "All printing strategies failed" };
}

// Strategy 1: Directly print to specified printer
async function tryDirectPrint(content, printerName) {
      console.log("[Strategy1] Trying direct print...");
  
  const printWindow = new BrowserWindow({
    show: false, // Hide window
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  
  const htmlContent = createPrintHTML(content);
  await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  
  const printOptions = {
    silent: true,
    printBackground: false,
    color: false,
    landscape: false,
    pagesPerSheet: 1,
    collate: false,
    copies: 1,
    pageSize: 'A4',
    margins: {
      marginType: 'printableArea'
    }
  };
  
  if (printerName) {
    printOptions.deviceName = printerName;
  }
  
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  try {
    const result = await printWindow.webContents.print(printOptions);
    printWindow.close();
    
    if (result && result.success) {
      return { success: true, message: "Direct print successful" };
    } else {
      throw new Error(result ? result.reason : "Print returned undefined");
    }
  } catch (err) {
    printWindow.close();
    throw err;
  }
}

// Strategy 2: PDF print
async function tryPDFPrint(content, printerName) {
      console.log("[Strategy2] Trying PDF print...");
  
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  
  const htmlContent = createPrintHTML(content);
  await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  
  const pdfOptions = {
    printBackground: false,
    color: false,
    landscape: false,
    pagesPerSheet: 1,
    collate: false,
    copies: 1,
    pageSize: 'A4'
  };
  
  if (printerName) {
    pdfOptions.deviceName = printerName;
  }
  
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  try {
    // First generate PDF
    const pdfData = await printWindow.webContents.printToPDF(pdfOptions);
    console.log("📄 PDF generated successfully, length:", pdfData.length);
    
    // Then print PDF
    const printOptions = {
      silent: true,
      printBackground: false,
      color: false,
      landscape: false,
      pagesPerSheet: 1,
      collate: false,
      copies: 1
    };
    
    if (printerName) {
      printOptions.deviceName = printerName;
    }
    
    const result = await printWindow.webContents.print(printOptions);
    printWindow.close();
    
    if (result && result.success) {
      return { success: true, message: "PDF print successful" };
    } else {
      throw new Error(result ? result.reason : "PDF print returned undefined");
    }
  } catch (err) {
    printWindow.close();
    throw err;
  }
}

// Strategy 3: Show print dialog
async function tryDialogPrint(content, printerName) {
      console.log("[Strategy3] Trying to show print dialog...");
  
  const printWindow = new BrowserWindow({
    show: true, // Show window
    width: 800,
    height: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  
  const htmlContent = createPrintHTML(content);
  await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  
  const printOptions = {
    silent: false, // Show dialog
    printBackground: false,
    color: false,
    landscape: false,
    pagesPerSheet: 1,
    collate: false,
    copies: 1,
    // Thermal printer optimization settings
    pageSize: 'A4', // Use standard A4 size
    margins: {
      marginType: 'printableArea'
    }
  };
  
  if (printerName) {
    printOptions.deviceName = printerName;
  }
  
      console.log("[Strategy3] Waiting for page to load...");
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  try {
    console.log("[Strategy3] Starting to show print dialog...");
    const result = await printWindow.webContents.print(printOptions);
          console.log("[Strategy3] Print dialog result:", result);
    
    // Wait for user action to complete - increase waiting time
    console.log("[Strategy3] Waiting for user action...");
    await new Promise(resolve => setTimeout(resolve, 10000)); // 10 seconds wait
          console.log("[Strategy3] Preparing to close window...");
    printWindow.close();
    
    // For dialog print, we assume success (user can cancel)
    return { success: true, message: "Print dialog displayed" };
  } catch (err) {
    console.error("[Strategy3] Error:", err);
    printWindow.close();
    throw err;
  }
}

// Create print HTML content - optimized for XP-80
function createPrintHTML(content) {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Order Print</title>
      <style>
        @page {
          size: 80mm auto;
          margin: 0;
        }
        body {
          font-family: 'Courier New', monospace;
          font-size: 12px;
          font-weight: bold;
          line-height: 1.2;
          margin: 0;
          padding: 1mm;
          white-space: pre;
          word-wrap: normal;
          width: 70mm;
          max-width: 70mm;
          overflow-y: auto;
          overflow-x: hidden;
          color: #000;
        }
        .receipt {
          width: 70mm;
          max-width: 70mm;
          overflow-y: auto;
          overflow-x: hidden;
        }
        /* Hide all scrollbars (webkit, firefox, IE) */
        body::-webkit-scrollbar, .receipt::-webkit-scrollbar {
          display: none;
        }
        body {
          scrollbar-width: none; /* Firefox */
          -ms-overflow-style: none; /* IE 10+ */
        }
        .receipt {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .menu-item {
          font-size: 16px !important; /* Dish name and Total enlarged by 33% (12px -> 16px) */
          font-weight: bold !important;
          line-height: 1.2 !important;
        }
        .menu-summary {
          font-size: 15px !important; /* Menu Summary enlarged by 25% (12px -> 15px) */
          font-weight: bold !important;
        }
        @media print {
          body, .receipt {
            overflow: visible !important;
          }
          body::-webkit-scrollbar, .receipt::-webkit-scrollbar {
            display: none !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="receipt">
        ${content.replace(/\n/g, '<br>')}
      </div>
    </body>
    </html>
  `;
}

// ✅ Test print function - for debugging different print settings
async function testPrintSettings(content, printerName, settings = {}) {
  console.log("🧪 [Test Print] Starting test print settings...");
  console.log("🧪 [Test Print] Printer:", printerName);
  console.log("🧪 [Test Print] Settings:", settings);
  
  const printWindow = new BrowserWindow({
    show: true,
    width: 800,
    height: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  
  // Use different HTML templates
  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Test Print</title>
      <style>
        @page {
          size: ${settings.pageSize || '80mm auto'};
          margin: ${settings.margin || '0'};
        }
        body {
          font-family: 'Courier New', monospace;
          font-size: ${settings.fontSize || '12px'};
          line-height: ${settings.lineHeight || '1.2'};
          margin: 0;
          padding: ${settings.padding || '2mm'};
          white-space: pre;
          word-wrap: normal;
          width: ${settings.width || '76mm'};
          max-width: ${settings.maxWidth || '76mm'};
          overflow: hidden;
        }
        .receipt {
          width: ${settings.width || '76mm'};
          max-width: ${settings.maxWidth || '76mm'};
          overflow: hidden;
        }
        @media print {
          body {
            width: ${settings.width || '76mm'} !important;
            max-width: ${settings.maxWidth || '76mm'} !important;
            font-size: ${settings.fontSize || '12px'} !important;
            line-height: ${settings.lineHeight || '1.2'} !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="receipt">
        ${content.replace(/\n/g, '<br>')}
      </div>
    </body>
    </html>
  `;
  
  await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  
  const printOptions = {
    silent: false,
    printBackground: false,
    color: false,
    landscape: false,
    pagesPerSheet: 1,
    collate: false,
    copies: 1,
    pageSize: settings.pageSize || 'A4',
    margins: {
      marginType: settings.marginType || 'printableArea'
    }
  };
  
  if (printerName) {
    printOptions.deviceName = printerName;
  }
  
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  try {
    console.log("🧪 [Test Print] Starting print...");
    const result = await printWindow.webContents.print(printOptions);
    console.log("🧪 [Test Print] Result:", result);
    
    await new Promise(resolve => setTimeout(resolve, 5000));
    printWindow.close();
    
    return { success: true, message: "Test print completed", result };
  } catch (err) {
    console.error("🧪 [Test Print] Error:", err);
    printWindow.close();
    return { success: false, message: err.message };
  }
}

// Add IPC handler for test print
ipcMain.handle('test-print', async (event, data) => {
  try {
    const { content, printerName, settings } = data;
    const result = await testPrintSettings(content, printerName, settings);
    return result;
  } catch (err) {
    console.error("❌ Test print failed:", err);
    return { success: false, message: err.message };
  }
});

ipcMain.handle('get-api-status', () => {
  console.log('[IPC] get-api-status:', fetcher.getLastApiSuccess());
  return { lastApiSuccess: fetcher.getLastApiSuccess() };
});
