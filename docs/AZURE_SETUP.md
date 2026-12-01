# การตั้งค่า Azure (สำหรับ IT / ผู้ดูแล subscription)

ระบบใช้บริการ Azure 2 ตัว ทั้งคู่เป็นทางเลือก ไม่ใส่ก็ใช้งานได้ด้วย Google Translate แต่ส่งไปมือถือได้เฉพาะเมื่อมี Web PubSub (เพราะเครือข่ายบริษัทบล็อก PeerJS)

| บริการ | ใช้ทำอะไร |
|---|---|
| **Azure AI Translator** | แปลข้อความ แทน Google Translate (Microsoft ระบุว่าไม่จัดเก็บข้อความที่ส่งแปล) |
| **Azure Web PubSub** | ส่งคำแปลสดไปมือถือผู้เข้าประชุม |

สร้างใน Azure Portal (<https://portal.azure.com>) ภายใต้ subscription ของบริษัท แนะนำ Region **Southeast Asia (Singapore)**

> ถ้าติดตั้งบน **Azure Static Web Apps** ([DEPLOY_AZURE.md](DEPLOY_AZURE.md)) ให้ใส่ key เป็น Environment variables ของ Static Web App แทนการกรอกในหน้าเว็บ
>
> ราคาและโควตา free tier ของ Azure เปลี่ยนได้ ตรวจสอบหน้า pricing ล่าสุดก่อนใช้งานจริง

---

## 1. Azure AI Translator

1. Portal → **Create a resource** → ค้นหา **Translator** → **Create**
2. Region: `Southeast Asia` · Pricing tier: **Free F0** (มีโควตาตัวอักษรฟรีต่อเดือน) หรือ **S1**
3. **Keys and Endpoint** → คัดลอก KEY 1 และ Location/Region
4. ใส่ในหน้าเว็บ: ตั้งค่า → 1. การฟังและแปล → Translator = Azure AI Translator → ใส่ Key / Region

## 2. Azure Web PubSub

1. Portal → **Create a resource** → ค้นหา **Web PubSub Service** → **Create**
2. Region: `Southeast Asia` · Pricing tier: **Free_F1** (จำกัดจำนวน connection และข้อความต่อวัน) หรือ **Standard_S1**
3. สร้างเสร็จ → เมนู **Keys** → คัดลอก **Connection string** (Primary)
   หน้าตาประมาณ `Endpoint=https://xxxx.webpubsub.azure.com;AccessKey=xxxx;Version=1.0;`
4. ใส่ในหน้าเว็บ: ตั้งค่า → 4. ส่งคำแปลไปมือถือ → Azure Web PubSub → Connection String
5. Hub name ใช้ค่าเริ่มต้น `livetranslate` ได้ ไม่ต้องสร้าง hub ล่วงหน้า

### ความปลอดภัยและการไม่บันทึกข้อมูล
- Access Key ไม่ออกจากเครื่อง host: หน้าเว็บสร้าง token เองด้วย Web Crypto
- token ของมือถือ (อยู่ใน QR): **เข้าร่วมห้องได้อย่างเดียว** ส่งข้อความปลอมไม่ได้ และหมดอายุ 12 ชั่วโมง
- Web PubSub เป็นการส่งต่อข้อความแบบสด ไม่ได้เก็บข้อความไว้ ระบบนี้ไม่ได้เปิดฟีเจอร์ที่บันทึกข้อความ (เช่น event handler หรือ diagnostic log ที่เก็บเนื้อหา) ไม่ควรเปิดเพิ่ม
- ถ้า Access Key รั่ว ให้กด **Regenerate** ในเมนู Keys ทันที

## 3. Network / Firewall

ถ้าเครือข่ายบริษัทมี proxy หรือ firewall ให้เปิดให้เครื่อง host เข้าถึง:

| ใช้กับ | Host |
|---|---|
| Azure Translator | `api.cognitive.microsofttranslator.com` |
| Azure Web PubSub | `*.webpubsub.azure.com` (WebSocket) ทั้งเครื่อง host และมือถือ |
| Google Translate | `translate.googleapis.com` |
| Speech recognition | Chrome: บริการเสียงของ Google · Edge: บริการเสียงของ Microsoft |
| PeerJS (ถ้าจะใช้) | `0.peerjs.com` (WebSocket) + WebRTC (UDP) |
| ฟอนต์ | `fonts.googleapis.com`, `fonts.gstatic.com` |
