# การตั้งค่า Azure (สำหรับ IT / ผู้ดูแล subscription)

ทุก resource ด้านล่างสร้างใน Azure Portal (<https://portal.azure.com>) ภายใต้ subscription ของบริษัท
แนะนำ Region **Southeast Asia (Singapore)** เพื่อความหน่วงต่ำจากประเทศไทยและ CLMV

> ถ้าติดตั้งบน **Azure Static Web Apps** ([DEPLOY_AZURE.md](DEPLOY_AZURE.md)) ให้ใส่ key เป็น Environment variables ของ Static Web App แทนการกรอกในหน้าเว็บ
>
> ราคาและโควตา free tier ของ Azure เปลี่ยนได้ ตรวจสอบหน้า pricing ล่าสุดก่อนใช้งานจริง

---

## 1. Azure AI Speech (จำเป็นสำหรับโหมด Azure Speech)

1. Portal → **Create a resource** → ค้นหา **Speech** (Azure AI services | Speech) → **Create**
2. Region: `Southeast Asia` · Pricing tier: **Free F0** (ทดลอง) หรือ **Standard S0** (ใช้งานจริง)
3. สร้างเสร็จ → เมนู **Keys and Endpoint** → คัดลอก **KEY 1** และ **Location/Region** (เช่น `southeastasia`)
4. ใส่ในหน้าเว็บ: ตั้งค่า → 2. Azure Speech → Speech Key / Region

ระบบใช้ฟีเจอร์ **Speech translation** + **Continuous language identification** (ไทย/อังกฤษ)
แปลไปยัง `en, th, vi, zh-Hans, km, id, my` ใน stream เดียว
ค่าใช้จ่ายคิดตามชั่วโมงเสียงที่ส่งเข้าไป (ไม่คิดตามจำนวนภาษาปลายทาง ตรวจสอบรายละเอียดในหน้า pricing)

## 2. Azure AI Translator (ทางเลือก สำหรับโหมดฟรี)

ใช้แทน Google Translate ในโหมดฟรี เพื่อให้ข้อความอยู่ใน Microsoft ecosystem

1. Portal → **Create a resource** → ค้นหา **Translator** → **Create**
2. Region: `Southeast Asia` · Pricing tier: **Free F0** (มีโควตาตัวอักษรฟรีต่อเดือน)
3. **Keys and Endpoint** → คัดลอก KEY 1 และ Location/Region
4. ใส่ในหน้าเว็บ: ตั้งค่า → 2. โหมดฟรี: การแปล → Translator = Azure AI Translator

## 3. Azure Web PubSub (ทางเลือก สำหรับส่งคำแปลไปมือถือ)

ใช้แทน PeerJS เมื่อเครือข่ายบริษัทบล็อก WebRTC หรือต้องการให้ข้อมูลอยู่ใน Azure

1. Portal → **Create a resource** → ค้นหา **Web PubSub Service** → **Create**
2. Region: `Southeast Asia` · Pricing tier: **Free_F1** (จำกัดจำนวน connection และข้อความต่อวัน) หรือ **Standard_S1**
3. สร้างเสร็จ → เมนู **Keys** → คัดลอก **Connection string** (Primary)
   หน้าตาประมาณ `Endpoint=https://xxxx.webpubsub.azure.com;AccessKey=xxxx;Version=1.0;`
4. ใส่ในหน้าเว็บ: ตั้งค่า → 5. ส่งคำแปลไปมือถือ → Azure Web PubSub → Connection String
5. Hub name ใช้ค่าเริ่มต้น `livetranslate` ได้ ไม่ต้องสร้าง hub ล่วงหน้า

### การทำงานด้านความปลอดภัย
- Access Key ไม่ออกจากเครื่อง host: หน้าเว็บสร้าง JWT token เองด้วย Web Crypto
- token ของ host: ส่งข้อความเข้า group ของห้อง + ฟังคำขอ history
- token ของมือถือ (อยู่ใน QR): **เข้าร่วม group ของห้องได้อย่างเดียว** ส่งคำบรรยายปลอมไม่ได้ และหมดอายุ 12 ชั่วโมง
- ถ้า Access Key รั่ว ให้กด **Regenerate** ในเมนู Keys ทันที

## 4. Network / Firewall

ถ้าเครือข่ายบริษัทมี proxy หรือ firewall ให้เปิดให้เครื่อง host เข้าถึง:

| ใช้กับ | Host |
|---|---|
| Azure Speech | `*.stt.speech.microsoft.com`, `*.api.cognitive.microsoft.com` |
| Azure Translator | `api.cognitive.microsofttranslator.com` |
| Azure Web PubSub | `*.webpubsub.azure.com` (WebSocket) |
| PeerJS | `0.peerjs.com` (WebSocket) + WebRTC (UDP) |
| Google (โหมดฟรี) | `translate.googleapis.com` และบริการเสียงของ Chrome |
| ฟอนต์ | `fonts.googleapis.com`, `fonts.gstatic.com` |

## 5. ข้อแนะนำสำหรับใช้งานระยะยาว

การกรอก key ใน browser เหมาะกับเครื่องของผู้จัดประชุมที่ควบคุมได้
ถ้าจะเปิดให้หลายแผนกใช้ ควรเพิ่ม **Azure Function** เล็ก ๆ ที่ออก Speech authorization token (อายุ 10 นาที) และ Web PubSub client URL ให้หน้าเว็บ โดยล็อกด้วย Entra ID ของบริษัท เพื่อไม่ต้องแจก key ให้ผู้ใช้
