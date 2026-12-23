# Battle of Talingchan เถื่อน (Vite Project)

โปรเจกต์นี้ดัดแปลงจากต้นแบบที่แกะมา ให้ทำงานในโครงสร้าง **Vite** (`c:\project-c`) อย่างเป็นระเบียบ พร้อมแยกไฟล์ CSS, ข้อมูลการ์ด, โมดูล JavaScript และไฟล์สื่อ (`public/`)

## คำสั่งใช้งาน

```bash
# รันโหมดพัฒนา (เปิดบนเบราว์เซอร์ผ่าน http://localhost:5173)
npm run dev

# บิลด์สำหรับนำไปโฮสต์ (ผลลัพธ์อยู่ที่ dist/)
npm run build

# พรีวิวไฟล์ที่บิลด์แล้ว
npm run preview
```

## โครงสร้างโปรเจกต์

* `index.html` — หน้า HTML หลักของแอป
* `vite.config.js` — ปลั๊กอิน `classic-game-bundle` รวมโมดูลเกม (`src/data/01-card-db-header.js` และ `src/js/01..11`) ให้แชร์ global scope เหมือนต้นฉบับทั้งใน `dev` และ `build`
* `src/main.js` — โหลด CSS ทั้ง 2 ไฟล์เข้าสู่ Vite pipeline
* `src/styles/` — `01-base-and-table.css`, `02-phone-layout.css` (แก้ `line-clamp` compatibility ครบแล้ว)
* `src/data/` — ฐานข้อมูลการ์ด (`01-card-db-header.js`, `card-db.json`, `starters.json`)
* `src/js/` — โมดูลเกม `00` ถึง `11` (รวมแพตช์ `tcIsOwner`/`tcIsAdmin` แบบเทียบแท็กเต็ม และ `deckProblems`/`banCounts`/`mdTile` กันข้อมูลการ์ดเสียแล้ว)
* `public/` — ไฟล์สคริปต์ภายนอก (`firebase-config.js`, `peerjs.min.js`, `paho-mqtt.min.js`), รูปภาพ (`img/`), แพ็กการ์ด (`pack/*.json`), และเสียง (`voice/*.mp3`)
"# ex_game" 
