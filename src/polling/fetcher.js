const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { v4: uuidv4 } = require("uuid");
const { playReminderSound } = require("./sound");
const { printOrder } = require("./printer");
const { saveOrderLog } = require("./logger");
let config;
try {
  // 优先读取 asar 外部（app 旁边）
  let configPath = path.join(process.resourcesPath, 'config.json');
  if (!fs.existsSync(configPath)) {
    // fallback: asar 内部或源码目录
    configPath = path.join(__dirname, 'config.json');
  }
  console.log('[Config] Loading config from:', configPath);
  config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
} catch (e) {
  console.error('Failed to load config.json:', e);
  config = {};
}
const notifier = require("node-notifier");
const { app } = require('electron');
let userDataPath;
try {
  userDataPath = app && app.getPath ? app.getPath('userData') : __dirname;
} catch {
  userDataPath = __dirname;
}

let latestOrder = null;
let latestOrders = []; // 最多 100 条历史记录
let lastApiSuccess = null; // null=未请求，true=成功，false=失败

const idTrackerPath = path.join(userDataPath, ".id_tracker.json");
const cachePath = path.join(userDataPath, "orders_cache.json");

// ✅ 获取今日编号
function getTodayDisplayId() {
  const today = new Date().toISOString().slice(0, 10);
  let state = { date: today, counter: 0 };

  try {
    if (fs.existsSync(idTrackerPath)) {
      const raw = fs.readFileSync(idTrackerPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed.date === today) {
        state = parsed;
      }
    }
  } catch (err) {
    console.warn("⚠️ Failed to read ID tracker:", err.message);
  }

  state.counter += 1;
  fs.writeFileSync(idTrackerPath, JSON.stringify(state));
  return state.counter;
}

// ✅ 加载本地缓存 orders_cache.json
function loadOrderCache() {
  try {
    if (fs.existsSync(cachePath)) {
      const raw = fs.readFileSync(cachePath, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        latestOrders = parsed;
        console.log(`✅ Loaded ${parsed.length} orders from cache.`);
      }
    }
  } catch (err) {
    console.warn("⚠️ Failed to load order cache:", err.message);
  }
}

// ✅ 写入缓存
function writeOrderCache() {
  try {
    fs.writeFileSync(cachePath, JSON.stringify(latestOrders, null, 2));
  } catch (err) {
    console.error("❌ Failed to write cache:", err.message);
  }
}

// ✅ 拉取订单
async function fetchOrder() {
  console.log("[Polling] fetchOrder called, url:", config.order_api_url);
  try {
    const res = await axios.get(config.order_api_url, { timeout: 20000 });
    lastApiSuccess = true; // 只要请求成功就设为true
    const { success, order } = res.data;

    if (success && order) {
      console.log("🚀 Callback fired with order:", order);

      if (!order.id) {
        order.id = uuidv4();
        console.warn("⚠️ Injected missing ID:", order.id);
      }
      if (!order.created_at) {
        order.created_at = new Date().toLocaleString();
      }
      if (!order.phone_number && order.from_number) {
        order.phone_number = order.from_number;
      }
      if (!order.total_amount && order.total) {
        order.total_amount = String(order.total);
      }

      order.display_id = getTodayDisplayId();

      latestOrder = order;
      addOrderToHistory(order);

      console.log("📦 New order received. Preparing to print...");
      playReminderSound();
      showDesktopNotification(order);
      printOrder(order);
      saveOrderLog(config.store, order);
    } else {
              console.log("[Polling] No new orders...");
    }
  } catch (err) {
    console.error("❌ Failed to fetch order:", err.message);
    lastApiSuccess = false;
  }
}

// ✅ 插入订单历史 + 去重 + 写入缓存
function addOrderToHistory(order) {
  console.log("🔎 Try to insert order:", order);
  if (!order || !order.id) {
    console.warn("⚠️ Skip: order missing id");
    return;
  }

  // ✅ 避免重复插入相同 ID 的订单
  if (latestOrders.some((o) => o.id === order.id)) {
    console.warn("⚠️ Skip duplicate order:", order.id);
    return;
  }

  latestOrders.unshift(order);
  if (latestOrders.length > 100) latestOrders.pop();
  console.log("📦 Added to history. Total:", latestOrders.length);

  writeOrderCache();
}

// ✅ 桌面提醒
function showDesktopNotification(order) {
  const name = order.first_name || "Customer";
  const total = order.total_amount || "Order";
  notifier.notify({
    title: "🧾 New Order",
    message: `${name} placed an order (${total})`,
    sound: true,
    wait: false,
  });
}

// ✅ 启动轮询
function startPolling() {
  loadOrderCache();
      console.log("[Polling] Retell polling started. Interval:", config.poll_interval_sec, "sec");

  fetchOrder();
  setInterval(fetchOrder, config.poll_interval_sec * 1000);
}

// ✅ 模块导出
module.exports = {
  startPolling,
  getLatestOrder: () => latestOrder,
  getLatestOrders: () => latestOrders,
  addOrderToHistory,
  getLastApiSuccess: () => lastApiSuccess,
};
