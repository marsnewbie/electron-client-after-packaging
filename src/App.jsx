import React, { useEffect, useState } from "react";

export default function App() {
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [defaultPrinter, setDefaultPrinter] = useState("");
  const [xprinter, setXprinter] = useState("");
  const [printStatus, setPrintStatus] = useState("");
  const [selectedPrinter, setSelectedPrinter] = useState("");
  const [tempSelectedPrinter, setTempSelectedPrinter] = useState(""); // 临时选择的打印机
  const [showPrinterConfirm, setShowPrinterConfirm] = useState(false); // 显示确认对话框
  const [showPrinters, setShowPrinters] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(navigator.onLine ? "on" : "offline");
  const [apiConnectionStatus, setApiConnectionStatus] = useState(null); // null=未知，on=正常，offline=失败

  useEffect(() => {
    // 监听本地网络状态
    const handleOnline = () => setConnectionStatus("on");
    const handleOffline = () => setConnectionStatus("offline");
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // 页面挂载时立即获取一次Merchant Connection状态
    (async () => {
      try {
        const result = await window.electronAPI.getApiStatus();
        setApiConnectionStatus(result.lastApiSuccess === true ? "on" : "offline");
      } catch {
        setApiConnectionStatus("offline");
      }
    })();

    // 定时获取API连接状态
    const interval = setInterval(async () => {
      try {
        const result = await window.electronAPI.getApiStatus();
        setApiConnectionStatus(result.lastApiSuccess === true ? "on" : "offline");
      } catch {
        setApiConnectionStatus("offline");
      }
    }, 20000); // 20秒轮询一次
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const fetchAll = async () => {
      try {
        const history = await window.electronAPI.getLatestOrders();
        console.log("[UI] Got orders:", history);
        setOrders(history || []);
        // setConnectionStatus("on"); // 不再依赖API轮询
      } catch (e) {
        console.error("❌ Failed to fetch orders", e);
        // setConnectionStatus("offline"); // 不再依赖API轮询
      }
    };

    const fetchPrinters = async () => {
      try {
        const result = await window.electronAPI.getPrinters();
        setPrinters(result.printers || []);
        setDefaultPrinter(result.defaultPrinter || "");
        // 删除无用的xprinter自动选择逻辑
        // 不再需要setSelectedPrinter、setTempSelectedPrinter
        console.log("[UI] Got printers:", result);
      } catch (e) {
        console.error("❌ Failed to fetch printers", e);
      }
    };

    fetchAll();
    fetchPrinters();
    
    const interval = setInterval(fetchAll, 5000);
    return () => clearInterval(interval);
  }, []);

  // 监听打印结果
  useEffect(() => {
    window.electronAPI.onActionResult((result) => {
      setPrintStatus(result.message);
      setTimeout(() => setPrintStatus(""), 3000); // 3秒后清除状态
    });
  }, []);

  const handleAction = (type) => {
    if (!selectedOrder) return;
    if (type === "print") {
      setPrintStatus("正在发送打印任务...");
      window.electronAPI.triggerAction({ 
        type: "print", 
        orderId: selectedOrder.id,
        printerName: selectedPrinter 
      });
    } else if (type === "details") {
      console.log("[UI] Opening details for order:", selectedOrder);
      setShowDetails(true);
    }
  };

  // 1. 顶部Printer Status判断
  const defaultPrinterObj = printers.find(p => (p.Name || p.name) === defaultPrinter);
  const printerStatusText = defaultPrinterObj && defaultPrinterObj.isOnline ? 'Connected' : 'Not Connected';

  // 2. 打印机选择下拉框只显示isOnline=true的打印机
  // 3. Available Printers列表：物理打印机绿色+🖨️，虚拟打印机灰色+💻，并显示(Offline)状态

  return (
    <div style={{ padding: "20px", fontFamily: "sans-serif" }}>
      <h2>🧾 Order Assistant</h2>

      {/* Printer Status */}
      <div style={{ 
        marginBottom: "12px", 
        padding: "8px", 
        backgroundColor: "#f0f8ff", 
        borderRadius: "4px",
        border: "1px solid #ccc"
      }}>
        <strong>🖨️ Printer Status:</strong>
        <div>Status: {printerStatusText}</div>
        <div>Default Printer: {defaultPrinter || "Not Set"}</div>
        <div>Available Printers: {printers.length}</div>
        {/* Printer Selection */}
        {/* 删除Select Printer下拉框和确认按钮 */}
        {printStatus && (
          <div style={{ color: printStatus.includes("success") ? "green" : "red" }}>
            Status: {printStatus}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div style={{ marginBottom: "12px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => handleAction("details")} disabled={!selectedOrder}>
          View Details
        </button>{" "}
        <button 
          onClick={() => handleAction("print")} 
          disabled={!selectedOrder}
          style={{ 
            backgroundColor: "#4CAF50",
            color: "white"
          }}
        >
          Print Order
        </button>{" "}
        <button onClick={() => window.location.reload()}>Manual Refresh</button>
        {/* Wifi Connection 状态指示灯 */}
        <span style={{ display: "flex", alignItems: "center", marginLeft: 8 }}>
          <span style={{
            display: "inline-block",
            width: 12,
            height: 12,
            borderRadius: "50%",
            backgroundColor: connectionStatus === "on" ? "#4CAF50" : "#f44336",
            marginRight: 6,
            border: "1px solid #888"
          }}></span>
          <span style={{ color: connectionStatus === "on" ? "#4CAF50" : "#f44336", fontWeight: 500 }}>
            Wifi Connection: {connectionStatus === "on" ? "On" : "Offline"}
          </span>
        </span>
        {/* Merchant Connection 状态指示灯 */}
        <span style={{ display: "flex", alignItems: "center", marginLeft: 8 }}>
          <span style={{
            display: "inline-block",
            width: 12,
            height: 12,
            borderRadius: "50%",
            backgroundColor: apiConnectionStatus === "on" ? "#4CAF50" : "#f44336",
            marginRight: 6,
            border: "1px solid #888"
          }}></span>
          <span style={{ color: apiConnectionStatus === "on" ? "#4CAF50" : "#f44336", fontWeight: 500 }}>
            Merchant Connection: {apiConnectionStatus === "on" ? "On" : "Offline"}
          </span>
        </span>
      </div>

      {/* Available Printers 折叠栏 */}
      <div style={{ marginBottom: "12px", padding: "8px", backgroundColor: "#f9f9f9", borderRadius: "4px", border: "1px solid #ddd" }}>
        <div style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }} onClick={() => setShowPrinters(v => !v)}>
          <strong style={{ fontSize: 18, display: 'flex', alignItems: 'center' }}>
            <span role="img" aria-label="printers">📋</span> Available Printers:
          </strong>
          <span style={{ marginLeft: 8, fontSize: 18 }}>{showPrinters ? '▼' : '▶'}</span>
        </div>
        {showPrinters && (
          <ul style={{ margin: "8px 0 4px 20px", paddingLeft: 0 }}>
            {printers.map((printer, index) => (
              <li key={index} style={{
                color: printer.isOnline ? "green" : "#888",
                fontWeight: printer.isOnline ? "bold" : "normal",
                display: 'flex', alignItems: 'center',
                marginBottom: 4
              }}>
                {printer.isPhysical ? '🖨️' : '💻'}
                <span style={{marginLeft: 4}}>{printer.Name || printer.name}</span>
                <span style={{marginLeft: 8, color: printer.isOnline ? "green" : "red"}}>
                  ({printer.isOnline ? "Online" : "Offline"})
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Order Table */}
      <table border="1" cellPadding="8" style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr style={{ backgroundColor: "#f0f0f0" }}>
            <th>Order ID</th>
            <th>Time</th>
            <th>Customer</th>
            <th>Phone</th>
            <th>Total</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.length > 0 ? (
            orders.map((order, index) => (
              <tr
                key={order.id || index}
                onClick={() => setSelectedOrder(order)}
                style={{
                  backgroundColor: selectedOrder?.id === order.id ? "#e0f7fa" : "white",
                  cursor: "pointer",
                }}
              >
                <td>{order.display_id || "-"}</td>
                <td>{order.created_at || "—"}</td>
                <td>{order.first_name || "-"}</td>
                <td>{order.phone_number || "-"}</td>
                <td>{order.total_amount || "0.00"}</td>
                <td>{index === 0 ? "🆕 New" : "📄 History"}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan="6" style={{ textAlign: "center", padding: "20px" }}>
                📭 No Orders
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Order Details */}
      {showDetails && selectedOrder && (
        <div>
          <div
            style={{
              marginTop: "20px",
              padding: "16px",
              border: "2px solid #2196F3",
              borderRadius: "8px",
              backgroundColor: "#ffffff",
              position: "relative",
              zIndex: 1000,
              boxShadow: "0 4px 8px rgba(0,0,0,0.1)",
              maxHeight: "400px",
              overflowY: "auto"
            }}
          >
            <h3>📋 Order Details</h3>
            <table cellPadding={6}>
              <tbody>
                {Object.entries(selectedOrder).map(([key, value]) => (
                  <tr key={key}>
                    <td style={{ fontWeight: "bold", textAlign: "right" }}>{key}</td>
                    <td>{String(value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: "10px" }}>
              <button 
                onClick={() => setShowDetails(false)}
                style={{ 
                  backgroundColor: "#f44336",
                  color: "white",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer"
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
