# Live Meeting Translator

ระบบแปลเสียงประชุมแบบสด (real-time) สำหรับการประชุมที่พูด **ภาษาไทย** และ **ภาษาอังกฤษ**
แปลเป็น 7 ภาษา: **English · ไทย · Tiếng Việt · 中文 · ភាសាខ្មែរ · Bahasa Indonesia · မြန်မာ**

หน้าตาตาม **Thai Wah Design System** (Navy #201060 · Cyan #00B0F0 · ฟอนต์ Prompt · โลโก้ทางการ)

**ใช้งาน:** https://tapaath.github.io/live-meeting-translator/ · **ทดลองหน้าจอ:** https://tapaath.github.io/live-meeting-translator/?demo=1

## หลักการ: แปลสดเท่านั้น ไม่มีการบันทึก

- ไม่มีปุ่มดาวน์โหลด transcript และไม่มีการเขียนเสียง ข้อความ หรือคำแปลลงไฟล์ ฐานข้อมูล หรือ storage ใด ๆ
- หน้าจอเก็บไว้ในหน่วยความจำเฉพาะไม่กี่บรรทัดที่กำลังแสดง บรรทัดเก่าถูกทิ้งทันทีที่มีบรรทัดใหม่ และหายทั้งหมดเมื่อกด **ล้างหน้าจอ** หรือปิดหน้า
- มือถือที่เข้าทีหลังจะ **ไม่** ได้รับข้อความย้อนหลัง เห็นเฉพาะคำแปลสดนับจากเวลาที่เข้า
- สิ่งที่เก็บในเบราว์เซอร์มีแค่ค่าตั้งค่า (ภาษา ขนาดตัวอักษร ธีม key ของ Translator ถ้ากรอก) ไม่มีเนื้อหาการประชุม

ข้อที่ควรรู้: การถอดเสียงทำโดยบริการของเบราว์เซอร์ (Chrome ส่งเสียงไปประมวลผลที่ Google, Edge ส่งไปที่ Microsoft) และการแปลทำโดย Google Translate หรือ Azure AI Translator ระบบนี้ไม่บันทึกอะไร แต่ควบคุมนโยบายของผู้ให้บริการภายนอกไม่ได้ สำหรับประชุมที่มีข้อมูลลับ แนะนำ **Edge + Azure AI Translator** (Microsoft ระบุว่า Translator ไม่จัดเก็บข้อความที่ส่งแปล)

## ความสามารถ

| | |
|---|---|
| **แสดงผล 2 แบบ** | (1) **จอเดียว** ขึ้นโปรเจกเตอร์หรือแชร์จอใน Teams เลือกได้ว่าจะโชว์ภาษาไหน · (2) **มือถือรายคน** สแกน QR แล้วเลือกภาษาของตัวเอง |
| **การฟัง** | Speech recognition ของ Chrome / Edge จากไมโครโฟนของเครื่อง กดเลือกภาษาที่กำลังพูด ไทย / English (คีย์ลัด T / E) |
| **การแปล** | Google Translate (ฟรี) หรือ Azure AI Translator (Microsoft) |
| **ส่งไปมือถือ** | Firebase Realtime Database (ฟรี) · Azure Web PubSub · PeerJS (เครือข่าย Thai Wah บล็อกอยู่) |
| **อื่น ๆ** | โหมดเต็มจอ, ธีม Navy / Light / พื้นเขียวสำหรับ OBS, มือถืออ่านออกเสียงคำแปลได้ |

---

## 1. วิธีใช้งาน

1. เปิดหน้าห้องควบคุมด้วย **Google Chrome** หรือ **Microsoft Edge** บนเครื่องที่ต่อไมโครโฟน
2. ข้อ 1 เลือก Translator (ถ้าเลือก Azure ให้ใส่ Key และ Region)
3. ข้อ 2 ติ๊กภาษาที่จะแปล และภาษาที่จะ **ขึ้นจอ**
4. กด **เริ่มแปล** แล้วอนุญาตไมโครโฟน
5. เวลาผู้พูดเปลี่ยนภาษา กดปุ่ม **ไทย / English** ด้านบน หรือกดคีย์ **T** / **E**
6. กด **ขึ้นจอ** เพื่อแสดงเต็มจอ (Esc หรือดับเบิลคลิกเพื่อออก)

### ประชุมออนไลน์ (Teams)
ระบบรับเสียงจากไมโครโฟนของเครื่องเท่านั้น ถ้าต้องการแปลเสียงจาก Teams มี 2 ทาง
- เปิดเสียง Teams ออกลำโพง แล้ววางเครื่องที่รันระบบนี้ใกล้ลำโพง (ง่ายสุด คุณภาพพอใช้)
- ติดตั้ง virtual audio cable (เช่น VB-CABLE) ให้ IT ตั้งเป็นไมโครโฟนเริ่มต้น เสียงจะชัดกว่า

### มือถือรายคน
1. ข้อ 4 เลือกช่องทาง **Firebase Realtime Database** แล้ววาง Firebase config (วิธีสร้าง: [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md)) หรือ Azure Web PubSub / PeerJS
2. กด **มือถือ / QR** ให้ผู้เข้าประชุมสแกน แล้วเลือกภาษาของตัวเอง
3. หน้าห้องควบคุมต้อง **เปิดค้างไว้** ตลอดการประชุม

---

## 2. ติดตั้ง

| | GitHub Pages (ใช้อยู่ตอนนี้) | Azure Static Web Apps |
|---|---|---|
| อยู่ใน Microsoft ecosystem | ไม่ | ใช่ |
| เก็บ key | กรอกใน browser ของเครื่อง host | ที่ server ผู้จัดประชุมใส่แค่ PIN |
| คู่มือ | [docs/GITHUB_SETUP.md](docs/GITHUB_SETUP.md) | [docs/DEPLOY_AZURE.md](docs/DEPLOY_AZURE.md) |

วิธีตั้งค่า Firebase (ส่งไปมือถือ): [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) · Azure Translator และ Web PubSub: [docs/AZURE_SETUP.md](docs/AZURE_SETUP.md)

---

## 3. ข้อจำกัดที่ควรรู้

- ต้องกดเลือกภาษาที่กำลังพูดเอง (speech recognition ของเบราว์เซอร์ตรวจจับภาษาอัตโนมัติไม่ได้)
- ใช้ได้เฉพาะ Chrome และ Edge (Safari / Firefox ไม่รองรับ)
- คุณภาพการแปล **ภาษาเขมรและพม่า** ยังต่ำกว่าภาษาอื่น ประเด็นสำคัญควรมีเอกสารที่คนแปลประกอบ
- คำบรรยายหน่วงประมาณ 1-3 วินาที และประโยคจะถูกแปลเมื่อผู้พูดเว้นจังหวะ
- PeerJS ใช้ไม่ได้บนเครือข่าย Thai Wah ปัจจุบัน (ทดสอบแล้ว `0.peerjs.com` ถูกบล็อก) ให้ใช้ Firebase หรือ Azure Web PubSub

---

## 4. แก้ปัญหา

| อาการ | วิธีแก้ |
|---|---|
| ขึ้น "ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน" | คลิกไอคอนกุญแจหน้า URL → Microphone → Allow แล้วรีเฟรช |
| ถอดเสียงผิดภาษา | ตรวจว่าปุ่ม ไทย / English ตรงกับภาษาที่กำลังพูด |
| คำแปลไม่ขึ้น | Google Translate อาจจำกัดจำนวนครั้ง ให้ปิด "แปลระหว่างพูด" หรือเปลี่ยนเป็น Azure Translator |
| มือถือค้างที่ "รอผู้จัดประชุม" | ตรวจว่าหน้าห้องควบคุมยังเปิดอยู่ ถ้าใช้ PeerJS ให้เปลี่ยนเป็น Azure Web PubSub |
| มือถือแสดงตัวอักษรเขมร/พม่าเป็นกล่อง | เครื่องไม่มีฟอนต์และโหลด Google Fonts ไม่ได้ ลองเชื่อมเน็ตอื่น |

---

## 5. โครงสร้างไฟล์

```
index.html               ห้องควบคุม + จอแสดงผล
viewer.html              หน้าสำหรับมือถือผู้เข้าประชุม
css/style.css            ธีม Thai Wah
js/host.js               ตรรกะหน้าห้องควบคุม
js/viewer.js             ตรรกะหน้ามือถือ
js/engine-webspeech.js   ฟังเสียงด้วย speech recognition ของเบราว์เซอร์
js/engine-demo.js        โหมดสาธิต (?demo=1)
js/translator.js         แปลข้อความ: Google / Azure Translator
js/relay.js              ส่งคำแปลสดไปมือถือ: Firebase / Azure Web PubSub / PeerJS
js/server.js             ตรวจหาและเรียก server บริษัท (/api)
js/langs.js              รายการภาษาและรหัสของแต่ละบริการ
assets/                  โลโก้ Thai Wah
vendor/                  ไลบรารี (Firebase, PeerJS, QR) ฝังในโปรเจกต์
api/                     Azure Functions: URL Web PubSub, proxy Translator (สำหรับ Azure Static Web Apps)
staticwebapp.config.json ตั้งค่า Azure Static Web Apps
docs/                    คู่มือ
```

---

## License

MIT · Third-party: Firebase JS SDK (Apache-2.0), PeerJS (MIT), qrcode-generator by Kazuhiko Arase (MIT)
