# Live Meeting Translator

ระบบแปลเสียงประชุมแบบสด (real-time) สำหรับการประชุมที่พูด **ภาษาไทย** และ **ภาษาอังกฤษ**
แปลเป็น 7 ภาษา: **English · ไทย · Tiếng Việt · 中文 · ភាសាខ្មែរ · Bahasa Indonesia · မြန်မာ**

หน้าตาตาม **Thai Wah Design System** (Navy #201060 · Cyan #00B0F0 · ฟอนต์ Prompt · โลโก้ทางการ)

ติดตั้งได้ 2 แบบ ใช้ไฟล์ชุดเดียวกัน:

| | Azure Static Web Apps (**แนะนำ**) | GitHub Pages |
|---|---|---|
| อยู่ใน Microsoft ecosystem | ใช่ (subscription บริษัท) | ไม่ |
| เก็บ key | ที่ server ผู้จัดประชุมใส่แค่ PIN | กรอกใน browser ของเครื่อง host |
| ล็อกเฉพาะบัญชี Thai Wah | ได้ (Standard plan) | ไม่ได้ |
| ค่าใช้จ่าย hosting | Free plan | ฟรี |
| คู่มือ | [docs/DEPLOY_AZURE.md](docs/DEPLOY_AZURE.md) | หัวข้อ 1 ด้านล่าง |

| | |
|---|---|
| **แสดงผล 2 แบบ** | (1) **จอเดียว** ขึ้นโปรเจกเตอร์หรือแชร์จอใน Teams เลือกได้ว่าจะโชว์ภาษาไหน · (2) **มือถือรายคน** สแกน QR แล้วเลือกภาษาของตัวเอง |
| **Engine 2 โหมด** | (1) **โหมดฟรี** Browser Speech Recognition + Google Translate / Azure Translator · (2) **โหมด Azure Speech** แม่นกว่า สลับไทย/อังกฤษอัตโนมัติ ดึงเสียงจาก Teams ได้ |
| **ส่งไปมือถือ 2 ช่องทาง** | (1) **PeerJS** ฟรี ไม่ต้องตั้งค่า · (2) **Azure Web PubSub** อยู่ใน Microsoft ecosystem มี free tier |
| **อื่น ๆ** | ดาวน์โหลด transcript (CSV เปิดใน Excel ได้ / TXT), คำศัพท์เฉพาะ (phrase list), โหมดเต็มจอ, พื้นเขียวสำหรับ OBS, มือถืออ่านออกเสียงคำแปลได้ |

---

## 1. นำขึ้น GitHub Pages (ไม่ต้องใช้ git)

> **คู่มือแบบละเอียดทีละขั้น:** [docs/GITHUB_SETUP.md](docs/GITHUB_SETUP.md) (รวมวิธีต่อ GitHub กับ Azure Static Web Apps)
> ถ้าจะใช้ Microsoft Azure โดยไม่ผ่าน GitHub ดู [docs/DEPLOY_AZURE.md](docs/DEPLOY_AZURE.md)

1. เข้า <https://github.com/new> ตั้งชื่อ repo เช่น `live-meeting-translator` แล้วกด **Create repository**
2. ในหน้า repo กด **Add file → Upload files** ลากไฟล์และโฟลเดอร์ทั้งหมดในโปรเจกต์นี้ขึ้นไป (`index.html`, `viewer.html`, `css/`, `js/`, `vendor/`, `assets/`, `docs/`, `README.md`, `.nojekyll`) โฟลเดอร์ `api/` ไม่จำเป็นสำหรับ GitHub Pages แล้วกด **Commit changes**
3. ไปที่ **Settings → Pages** → Source: **Deploy from a branch** → Branch: **main** / **(root)** → **Save**
4. รอ 1-2 นาที จะได้ลิงก์ `https://<username>.github.io/live-meeting-translator/`

> GitHub Pages ของ repo แบบ **Private** ต้องใช้ GitHub แบบเสียเงิน (Pro/Team/Enterprise) ถ้าใช้บัญชีฟรีต้องเป็น **Public** ซึ่งเปิดเผยแค่โค้ด ไม่มี key หรือเนื้อหาประชุมใด ๆ อยู่ใน repo

ถ้าใช้ git:
```bash
git remote add origin https://github.com/<username>/live-meeting-translator.git
git push -u origin main
```

**ทดลองดูหน้าจอโดยไม่ต้องใช้ไมค์:** เปิด `https://<username>.github.io/live-meeting-translator/?demo=1` แล้วกด **เริ่มแปล**

---

## 2. วิธีใช้งาน

เปิดหน้า `index.html` (ห้องควบคุม) ด้วย **Google Chrome** หรือ **Microsoft Edge** บนเครื่องที่รับเสียง

### โหมดฟรี (เริ่มใช้ได้ทันที)
1. ตั้งค่าข้อ 1 เลือก **โหมดฟรี**
2. ข้อ 3 ติ๊กภาษาที่จะแปล และภาษาที่จะ **ขึ้นจอ**
3. กด **เริ่มแปล** แล้วอนุญาตไมโครโฟน
4. เวลาผู้พูดเปลี่ยนภาษา ให้กดปุ่ม **ไทย / English** ด้านบน (หรือกดคีย์ **T** / **E**)

ข้อจำกัด: รับเสียงจากไมค์ default ของเครื่องเท่านั้น และต้องสลับภาษาเอง

### โหมด Azure Speech (แนะนำสำหรับประชุมจริง)
1. ถ้าติดตั้งบน Azure Static Web Apps: ใส่แค่ **PIN ผู้จัดประชุม** ในกล่อง Server บริษัท (ข้ามข้อ 2)
   ถ้าใช้ GitHub Pages: ขอ **Speech key** และ **Region** จาก IT (วิธีสร้างดู [docs/AZURE_SETUP.md](docs/AZURE_SETUP.md))
2. ข้อ 1 เลือก **โหมด Azure Speech** แล้วใส่ Key / Region
3. ภาษาต้นทางเลือก **Auto: ไทย + English** ระบบจะตรวจจับเองว่ากำลังพูดภาษาอะไร สลับกลางประโยคได้
4. แหล่งเสียง:
   - **ไมโครโฟน** สำหรับประชุมในห้อง
   - **เสียงประชุมออนไลน์** สำหรับ Teams/Zoom: เปิด Teams บนเว็บ (teams.microsoft.com) ในแท็บหนึ่ง แล้วตอนกดเริ่มให้เลือกแท็บนั้นและติ๊ก **Share tab audio** · ถ้าใช้ Teams app ให้เลือก **Entire screen** และติ๊ก **Share system audio** (Windows)
   - **ไมโครโฟน + เสียงประชุมออนไลน์** สำหรับประชุม hybrid
5. ใส่ **คำศัพท์เฉพาะ** เช่น ชื่อบริษัท ชื่อผลิตภัณฑ์ ชื่อคน คั่นด้วย `,` ช่วยให้ถอดเสียงแม่นขึ้น

### ขึ้นจอ (แบบที่ 1)
กดปุ่ม **ขึ้นจอ** จะเต็มจอแสดงเฉพาะคำบรรยาย กด **Esc** หรือดับเบิลคลิกเพื่อออก
ถ้าประชุมใน Teams ให้ **แชร์หน้าต่างนี้** ในห้องประชุม หรือใช้ธีม **พื้นเขียว** กับ OBS เพื่อซ้อนคำบรรยายบนวิดีโอ

### มือถือรายคน (แบบที่ 2)
1. ตั้งค่าข้อ 5 เลือกช่องทาง:
   - **PeerJS** ฟรี ไม่ต้องตั้งค่าอะไร
   - **Azure Web PubSub** ใส่ Connection String (วิธีสร้างดู [docs/AZURE_SETUP.md](docs/AZURE_SETUP.md))
2. กด **มือถือ / QR** แล้วให้ผู้เข้าประชุมสแกน
3. ผู้เข้าประชุมเลือกภาษาของตัวเอง ปรับขนาดตัวอักษร ดูต้นฉบับ หรือเปิด **อ่านออกเสียง** (ใส่หูฟัง) ได้
4. หน้าห้องควบคุมต้อง **เปิดค้างไว้** ตลอดการประชุม

ใช้แบบ 1 และแบบ 2 พร้อมกันได้

---

## 3. เลือกแบบไหนดี

| สถานการณ์ | Engine | ส่งไปมือถือ |
|---|---|---|
| ลองใช้ / ประชุมภายในทั่วไป | โหมดฟรี | PeerJS |
| ประชุมผู้บริหาร / ข้อมูลภายในบริษัท | **Azure Speech** | **Azure Web PubSub** |
| ประชุมออนไลน์ใน Teams | **Azure Speech** (เสียงประชุมออนไลน์) | ตามต้องการ |
| เครือข่ายบริษัทบล็อก WebRTC (มือถือต่อ PeerJS ไม่ได้) | ใดก็ได้ | **Azure Web PubSub** |

---

## 4. ความปลอดภัยและข้อมูล

- **ติดตั้งบน Azure Static Web Apps:** key อยู่ใน Environment variables ของ server หน้าเว็บได้รับแค่ token อายุสั้น และต้องใส่ PIN ผู้จัดประชุม
- **ติดตั้งบน GitHub Pages:** key เก็บใน browser ของเครื่องที่กรอกเท่านั้น (localStorage) ไม่ถูกส่งขึ้น GitHub ห้าม commit key ลงในโค้ด
- **โหมดฟรี** เสียงจะถูกส่งไปถอดความที่ Google (Chrome) หรือ Microsoft (Edge) และข้อความถูกส่งไป Google Translate (endpoint สาธารณะ ไม่มีสัญญาระดับองค์กร) **ไม่แนะนำสำหรับประชุมที่มีข้อมูลลับ**
- **โหมด Azure** ข้อมูลวิ่งผ่าน Azure subscription ของบริษัทเอง อยู่ภายใต้ข้อตกลงของ Microsoft กับองค์กร
- **Azure Web PubSub:** Access Key อยู่ที่เครื่อง host เท่านั้น ลิงก์ใน QR มี token ที่ **ดูได้อย่างเดียว** และ **หมดอายุใน 12 ชั่วโมง**
- **PeerJS:** ใช้ signalling server สาธารณะของ PeerJS เพื่อจับคู่เครื่อง ส่วนข้อความคำแปลวิ่งตรงระหว่างเครื่อง (WebRTC, เข้ารหัส DTLS) ใครมีรหัสห้องก็เข้าดูได้ กด **New room** ทุกครั้งที่เริ่มประชุมใหม่
- โหมด Azure ใช้ key ตรงจาก browser ซึ่งเหมาะกับเครื่องที่ IT/ผู้จัดประชุมควบคุม ถ้าจะเปิดให้หลายคนใช้ ควรทำ token service (Azure Function) ออก token อายุสั้นแทนการแจก key

---

## 5. ข้อจำกัดที่ควรรู้

- คุณภาพการแปล **ภาษาเขมรและพม่า** ด้วย machine translation ยังต่ำกว่าภาษาหลักอื่น ๆ ประเด็นสำคัญ (นโยบาย ความปลอดภัย ตัวเลข) ควรมีเอกสารแปลโดยคนประกอบ
- เสียงอ่านออกเสียงบนมือถือขึ้นกับเสียงที่มีในเครื่อง บางเครื่องไม่มีเสียงเขมร/พม่า
- โหมดฟรีต้องใช้ Chrome หรือ Edge (Safari/Firefox ไม่รองรับ)
- Azure Web PubSub **Free tier** จำกัดจำนวนการเชื่อมต่อพร้อมกันและจำนวนข้อความต่อวัน ถ้าผู้ชมเยอะหรือประชุมยาว ให้ปิด "ส่งข้อความระหว่างพูด" หรือใช้ Standard tier (ดูราคาล่าสุดที่หน้า Azure pricing)
- คำบรรยายมีความหน่วงประมาณ 1-3 วินาที

---

## 6. แก้ปัญหา

| อาการ | วิธีแก้ |
|---|---|
| กดเริ่มแล้วขึ้น "ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน" | คลิกไอคอนรูปกุญแจหน้า URL → Microphone → Allow แล้วรีเฟรช |
| แชร์แท็บแล้วขึ้น "ไม่มีเสียงถูกแชร์" | ตอนเลือกแท็บ ต้องติ๊ก **Share tab audio** ด้านล่างซ้ายของหน้าต่างเลือก |
| Azure error 1006 / 401 | Key หรือ Region ผิด หรือเครือข่ายบล็อก `*.stt.speech.microsoft.com` |
| มือถือค้างที่ "รอผู้จัดประชุม" | ตรวจว่าหน้าห้องควบคุมยังเปิดอยู่ และรหัสห้องตรงกัน ถ้ายังไม่ได้ ให้ใช้ Azure Web PubSub |
| คำแปลไม่ขึ้นในโหมดฟรี | Google Translate อาจจำกัดจำนวนครั้ง ให้ปิด "แปลระหว่างพูด" หรือเปลี่ยนเป็น Azure Translator |
| มือถือแสดงตัวอักษรเขมร/พม่าเป็นกล่อง | เครื่องไม่มีฟอนต์และโหลด Google Fonts ไม่ได้ ลองเชื่อมเน็ตอื่น |

---

## 7. โครงสร้างไฟล์

```
index.html               ห้องควบคุม + จอแสดงผล (host)
viewer.html              หน้าสำหรับมือถือผู้เข้าประชุม
css/style.css
js/host.js               ตรรกะหน้าห้องควบคุม
js/viewer.js             ตรรกะหน้ามือถือ
js/engine-webspeech.js   โหมดฟรี: Browser speech recognition
js/engine-azure.js       โหมด Azure: Speech translation + auto language detection
js/engine-demo.js        โหมดสาธิต (?demo=1)
js/translator.js         แปลข้อความ: Google / Azure Translator
js/audio.js              รับเสียง ไมค์ / แท็บ / ผสม + แปลงเป็น PCM 16 kHz
js/relay.js              ส่งคำแปลไปมือถือ: PeerJS / Azure Web PubSub
js/langs.js              รายการภาษาและรหัสของแต่ละ engine
js/server.js             ตรวจหาและเรียก server บริษัท (/api)
assets/                  โลโก้ Thai Wah (จาก Thai Wah Design System)
vendor/                  ไลบรารี (Azure Speech SDK, PeerJS, QR) ฝังในโปรเจกต์ ไม่พึ่ง CDN
api/                     Azure Functions: ออก token Speech / Web PubSub, proxy Translator
staticwebapp.config.json ตั้งค่า Azure Static Web Apps
docs/GITHUB_SETUP.md     คู่มือนำขึ้น GitHub ทีละขั้น
docs/DEPLOY_AZURE.md     ติดตั้งบน Microsoft Azure แทน GitHub
docs/AZURE_SETUP.md      วิธีสร้าง Azure resources
```

ขั้นสูง: ใช้ PeerServer ของตัวเองได้ โดยใส่ `<script>window.LMT_PEER_OPTS = { host: 'peer.example.com', port: 443, path: '/' }</script>` ก่อนโหลด `js/host.js` และ `js/viewer.js`

---

## License

MIT · Third-party: Microsoft Cognitive Services Speech SDK (MIT), PeerJS (MIT), qrcode-generator by Kazuhiko Arase (MIT)
