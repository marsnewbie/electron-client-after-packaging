const { contextBridge, ipcRenderer } = require("electron");

console.log("👋 preload.js loaded"); // ✅ preload 是否生效的关键标志

contextBridge.exposeInMainWorld("electronAPI", {
  // ✅ 获取最新订单（仅一条）
  getLatestOrder: async () => {
    try {
      const order = await ipcRenderer.invoke("get-latest-order");
      return order;
    } catch (err) {
      console.error("❌ Failed to get latest order from main:", err);
      return null;
    }
  },

  // ✅ 获取最近历史订单（最多 100 条）
  getLatestOrders: async () => {
    try {
      const orders = await ipcRenderer.invoke("get-latest-orders");
      return orders || [];
    } catch (err) {
      console.error("❌ Failed to get order history from main:", err);
      return [];
    }
  },

  // ✅ 获取可用打印机列表
  getPrinters: async () => {
    try {
      const result = await ipcRenderer.invoke("get-printers");
      return result;
    } catch (err) {
      console.error("❌ Failed to get printers from main:", err);
      return { printers: [], defaultPrinter: null };
    }
  },

  // ✅ 打印内容
  printContent: async (printData) => {
    try {
      const result = await ipcRenderer.invoke("print-content", printData);
      return result;
    } catch (err) {
      console.error("❌ Failed to print content:", err);
      return { success: false, message: "打印失败: " + err.message };
    }
  },

  // ✅ 触发动作（如打印）
  triggerAction: (action) => {
    ipcRenderer.send("trigger-action", action);
  },

  // ✅ 接收主进程回传的结果
  onActionResult: (callback) => {
    ipcRenderer.on("action-result", (_event, result) => {
      callback(result);
    });
  },

  // ✅ 获取API连接状态
  getApiStatus: async () => {
    try {
      return await ipcRenderer.invoke("get-api-status");
    } catch (err) {
      console.error("❌ Failed to get API status from main:", err);
      return { lastApiSuccess: null };
    }
  },
});
