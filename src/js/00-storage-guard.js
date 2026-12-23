/**
 * ============================================================================
 * 00-storage-guard.js (ต้นฉบับ index.html บรรทัด 12–38)
 * ============================================================================
 * หน้าที่:
 *   1) ป้องกันหน้าจอดำ (Crash) กรณีเบราว์เซอร์บล็อก localStorage/sessionStorage (เช่น โหมดไม่ระบุตัวตน)
 *   2) ตั้งค่า window.FB_CONFIG = "mock" โดยอัตโนมัติหากไม่มี query ?real
 *
 * หลักการทำงาน:
 *   - ทดลองเขียน/ลบคีย์ทดสอบ "__tc_test__" ใน window.localStorage
 *   - หากเกิด Exception จะสร้าง Object จำลองในหน่วยความจำ (in-memory mock) แล้วใช้
 *     Object.defineProperty ทับ window.localStorage และ window.sessionStorage
 *   - ตรวจ location.search ว่ามีพารามิเตอร์ real หรือไม่ เพื่อเลือกระหว่างฐานข้อมูล Mock กับ Real
 * ============================================================================
 */
/* Safe Storage Guard: Prevents black screen crash if user blocks cookies/site data in Chrome/Edge */
(function(){
  try {
    const k = "__tc_test__";
    window.localStorage.setItem(k, k);
    window.localStorage.removeItem(k);
  } catch(e) {
    console.warn("Storage restricted or blocked, enabling in-memory fallback:", e);
    const mem = {};
    const mock = {
      getItem: (k) => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); },
      removeItem: (k) => { delete mem[k]; },
      clear: () => { for (const k in mem) delete mem[k]; },
      get length() { return Object.keys(mem).length; },
      key: (i) => Object.keys(mem)[i] || null
    };
    try {
      Object.defineProperty(window, 'localStorage', { value: mock, configurable: true, writable: true });
    } catch(_) {}
    try {
      Object.defineProperty(window, 'sessionStorage', { value: mock, configurable: true, writable: true });
    } catch(_) {}
  }
})();
/* Always use local mock DB so the web can be hosted on ANY domain (Cloudflare Pages, Netlify, Vercel, localhost) with zero setup */
if(!/[?&]real\b/.test(location.search))window.FB_CONFIG="mock";