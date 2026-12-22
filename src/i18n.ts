import type { Lang } from "./types.js";

const DICT: Record<Lang, Record<string, string>> = {
  en: {
    lang_prompt: "Welcome to Bangkok Rent Now. Please choose a language.",
    lang_set: "I'll reply in English.",
    find_area: "Which area or BTS/MRT station do you want?",
    find_station: "Which station or sub-area do you prefer?",
    all_sukhumvit: "All Sukhumvit",
    all_sathorn: "All Sathorn",
    all_rama9: "All Rama 9",
    all_ratchada: "All Ratchada",
    all_ari: "All Ari",
    all_bangna: "All Bang Na",
    welcome_find: "Welcome. Which BTS/MRT area are you looking for?",
    menu_find: "Find a Room",
    menu_viewing: "Book a Viewing",
    menu_contact: "Contact Agent",
    find_budget: "What is the highest monthly rent you want? You can type 20000 or 20k.",
    find_type: "What room type do you want?",
    find_contract: "What contract length do you need?",
    contract_1y: "1 Year",
    contract_6m: "6 Months",
    find_six_month: "Most Bangkok condos require a 1-year lease. The team can confirm 6-month availability for any room you like.",
    qr_pets: "🐾 Pet-friendly",
    find_pets_area: "Pet-friendly. Which BTS/MRT area are you looking for?",
    find_pets_other: "I don't have a pet-friendly room for that exact search in the last 14 days. Here are other pet-friendly rooms posted recently.",
    find_pets_none: "I don't have a pet-friendly room posted in the last 14 days. I asked the team to check.",
    find_intro: "Here are posted rooms that match. I only share rooms that are still available.",
    find_none: "I don't have a posted available room that matches {what}. I sent a room request to the team.",
    find_low: "Our rooms start from {price}. I don't have a posted room at that budget.",
    find_nearby: "I don't have a posted room at {station} for that budget right now. Here are nearby rooms in {zone}: {stops}.",
    find_nearby_zone: "I don't have a posted room at {station} for that budget right now. Here are other rooms in {zone}.",
    find_more_none: "I don't have a posted room above that budget for this search.",
    find_floor_intro: "These are the lowest posted rooms right now, from {price}.",
    viewing_room: "Which room would you like to view? You can send the condo name.",
    viewing_room_bad: "I can't find that condo on the current posted list. Please send another condo name.",
    viewing_room_many: "A few posted rooms match that name. Please choose one.",
    viewing_time: "What times work for a viewing at {condo}? You can send more than one.",
    viewing_details_intro: "Please copy & fill in your details below so we can confirm the viewing:",
    viewing_details_remind: "Please fill in the customer details in the template above so we can confirm the viewing.",
    viewing_got: "Thank you. I sent your viewing request for {condo} ({time}). The team will confirm it with the owner.",
    viewing_confirmed: "Your viewing is confirmed.\n{condo}\nTime: {time}\nMap: {map}",
    viewing_other: "The team can't do that time. What other time works for you?",
    viewing_unavailable_intro: "That room isn't available for a viewing. Here are other posted rooms that are close.",
    viewing_unavailable_none: "That room isn't available for a viewing, and I don't have a similar posted room right now. The team will keep looking.",
    viewing_cancel: "I cancelled that viewing request and told the team.",
    viewing_change_ask: "What new time would you like? I told the team you want to change it.",
    viewing_change_got: "Thank you. I sent the new time ({time}) to the team.",
    contact_ask: "What do you need from the team?",
    contact_got: "Received. The team has your message and will reply.",
    tm30_room: "Which room is the TM30 for?",
    tm30_need: "What do you need for the TM30?",
    tm30_got: "Received. I sent the TM30 request to the team.",
    repair_problem: "What needs to be repaired?",
    repair_photo: "Please send a photo of the problem. If you can't, tap Skip photo.",
    repair_got: "Received. I sent the repair request to the team.",
    lease_choice: "What do you need help with?",
    lease_detail: "Which room, and what should the team know?",
    lease_got: "Received. I sent this to the team.",
    please_wait: "Please wait — the Bangkok Rent Now team will reply shortly.",
    ceo_checking: "The team is checking this and will confirm shortly.",
    team_check: "Our team will check and get back to you shortly.",
    photo_thanks: "Thank you for the photo. The team has it.",
    escalate: "I can't decide that or share owner details. I sent this to the team, and they will reply.",
    sheet_needed: "The live room list isn't connected on this chat yet, so I can't quote rooms or prices. I told the team to check for you.",
    sheet_down: "I can't reach the room list right now, so I won't guess prices or availability. I told the team.",
    cancelled_flow: "Okay, I stopped that. You can use the menu whenever you're ready.",
    reask: "I still need an answer to the last question.",
    phone_retry: "Please send a phone number we can reach you on.",
    profile_customerName: "What is your name?",
    profile_nationality: "What is your nationality?",
    profile_age: "How old are you?",
    profile_visaType: "What visa are you on? For example tourist, education, or work.",
    profile_gender: "What is your gender?",
    profile_people: "How many people will stay in the room?",
    profile_relationship: "What is the relationship of the people staying? For example solo, couple, friends, or family.",
    profile_smoke: "Do you smoke?",
    profile_career: "What is your job?",
    profile_company: "Which company or school are you with? If none, say none.",
    profile_pets: "Will you bring any pets?",
    profile_moveIn: "What is your move-in date?",
    profile_contractLength: "How long do you want the contract? For example 6 months or 1 year.",
    profile_phone: "What is your phone number?",
    qr_more_budget: "More budget",
    qr_another_area: "Another area",
    qr_another_type: "Another room type",
    qr_see: "See {price} rooms",
    qr_talk: "Talk to the team",
    qr_any_area: "Any Area",
    qr_any_type: "Any type",
    qr_skip_photo: "Skip photo",
    qr_yes: "Yes",
    qr_no: "No",
    lease_renewal: "Lease renewal",
    lease_question: "Lease question",
    lease_moveout: "Move-out",
    type_studio: "Studio",
    type_1br: "1 BR",
    type_2br: "2 BR",
    type_3br: "3 BR",
    group_room: "Saved room {condo}, unit {unit}.",
    group_rent: "Saved rent {key}: {value}.",
    group_rent_show: "Rent record:\n{summary}",
    group_bank: "Saved bank details.",
    group_bank_clear: "Cleared the bank details.",
    group_qr_wait: "Send the QR image next.",
    group_qr_saved: "Saved the QR image.",
    group_qr_clear: "Cleared the QR image.",
    group_tenant: "Saved tenant {name}.",
    group_owner: "Saved owner {name}.",
    group_paid: "Marked the latest photo as paid.",
    group_not_slip: "Marked the latest photo as not a slip.",
    group_no_slip: "There is no photo waiting to be checked.",
    group_slip_in: "Photo received. Reply ✅ Paid or ❌ Not a slip.",
    view_post: "View post",
    book_viewing: "Book viewing",
  },
  th: {
    lang_prompt: "ยินดีต้อนรับสู่ Bangkok Rent Now ค่ะ กรุณาเลือกภาษา",
    lang_set: "จะตอบเป็นภาษาไทยนะคะ",
    find_area: "สนใจทำเลหรือสถานีไหนคะ",
    find_station: "สนใจสถานีหรือย่านไหนคะ",
    all_sukhumvit: "สุขุมวิททั้งหมด",
    all_sathorn: "สาทรทั้งหมด",
    all_rama9: "พระราม 9 ทั้งหมด",
    all_ratchada: "รัชดาทั้งหมด",
    all_ari: "อารีย์ทั้งหมด",
    all_bangna: "บางนาทั้งหมด",
    welcome_find: "ยินดีต้อนรับค่ะ สนใจสถานี BTS/MRT ไหนคะ",
    menu_find: "หาห้อง",
    menu_viewing: "จองเข้าชม",
    menu_contact: "ติดต่อทีม",
    find_budget: "งบเช่ารายเดือนสูงสุดเท่าไหร่คะ พิมพ์ 20000 หรือ 20k ได้เลย",
    find_type: "ต้องการห้องแบบไหนคะ",
    find_contract: "ต้องการสัญญาแบบไหนคะ สัญญา 1 ปี (1 Year) หรือ สัญญา 6 เดือน (6 Months)",
    contract_1y: "สัญญา 1 ปี (1 Year)",
    contract_6m: "6 เดือน (6 Months)",
    find_six_month: "คอนโดส่วนใหญ่ในกรุงเทพทำสัญญา 1 ปีค่ะ ทีมสามารถเช็คให้ได้ว่าห้องไหนรับสัญญา 6 เดือน",
    qr_pets: "🐾 เลี้ยงสัตว์ได้",
    find_pets_area: "เลี้ยงสัตว์ได้ค่ะ สนใจสถานี BTS/MRT ไหนคะ",
    find_pets_other: "ยังไม่มีห้องเลี้ยงสัตว์ได้ที่ตรงเงื่อนไขใน 14 วันนี้ค่ะ นี่คือห้องเลี้ยงสัตว์ได้อื่นที่เพิ่งประกาศ",
    find_pets_none: "ยังไม่มีห้องเลี้ยงสัตว์ได้ที่ประกาศใน 14 วันนี้ค่ะ แจ้งทีมให้ช่วยเช็คแล้ว",
    find_intro: "นี่คือห้องที่ตรงเงื่อนไขและยังประกาศอยู่ค่ะ",
    find_none: "ตอนนี้ไม่มีห้องที่ประกาศไว้และตรงกับ {what} ค่ะ ส่งคำขอหาห้องให้ทีมแล้ว",
    find_low: "ห้องของเราเริ่มที่ {price} ค่ะ งบนี้ยังไม่มีห้องที่ประกาศไว้",
    find_nearby: "ตอนนี้ยังไม่มีห้องที่ {station} ในงบนี้ค่ะ นี่คือห้องใกล้เคียงใน {zone}: {stops}",
    find_nearby_zone: "ตอนนี้ยังไม่มีห้องที่ {station} ในงบนี้ค่ะ นี่คือห้องอื่นใน {zone}",
    find_more_none: "งบสูงกว่านี้สำหรับเงื่อนไขนี้ ยังไม่มีห้องที่ประกาศไว้ค่ะ",
    find_floor_intro: "นี่คือห้องที่ประกาศไว้ราคาต่ำสุด เริ่มที่ {price} ค่ะ",
    viewing_room: "สนใจเข้าชมห้องไหนคะ ส่งชื่อคอนโดมาได้เลย",
    viewing_room_bad: "ยังไม่เจอคอนโดนี้ในรายการที่ประกาศอยู่ค่ะ ส่งชื่ออื่นมาได้เลย",
    viewing_room_many: "มีหลายห้องที่ชื่อคล้ายกัน กรุณาเลือกห้องค่ะ",
    viewing_time: "สะดวกเข้าชม {condo} วันเวลาไหนคะ ส่งมาได้มากกว่า 1 เวลา",
    viewing_details_intro: "กรุณาคัดลอกแล้วกรอกรายละเอียดด้านล่าง เพื่อให้ทีมยืนยันการเข้าชมค่ะ",
    viewing_details_remind: "กรุณากรอกรายละเอียดในแบบฟอร์มด้านบน เพื่อให้ทีมยืนยันการเข้าชมค่ะ",
    viewing_got: "ขอบคุณค่ะ ได้รับคำขอเข้าชม {condo} เวลา {time} แล้ว ทีมจะยืนยันกับเจ้าของห้องให้ค่ะ",
    viewing_confirmed: "ยืนยันเวลานัดเข้าชมแล้วค่ะ\n{condo}\nเวลา: {time}\nแผนที่: {map}",
    viewing_other: "ทีมไม่สะดวกเวลานั้นค่ะ สะดวกเวลาอื่นเมื่อไหร่คะ",
    viewing_unavailable_intro: "ห้องนี้ยังนัดเข้าชมไม่ได้ค่ะ นี่คือห้องที่ประกาศไว้และใกล้เคียง",
    viewing_unavailable_none: "ห้องนี้ยังนัดเข้าชมไม่ได้ และตอนนี้ยังไม่มีห้องประกาศที่ใกล้เคียงค่ะ ทีมจะช่วยหาต่อ",
    viewing_cancel: "ยกเลิกคำขอเข้าชมให้แล้ว และแจ้งทีมแล้วค่ะ",
    viewing_change_ask: "สะดวกเวลาใหม่เมื่อไหร่คะ แจ้งทีมแล้วว่าต้องการเปลี่ยนเวลา",
    viewing_change_got: "ขอบคุณค่ะ ส่งเวลาใหม่ ({time}) ให้ทีมแล้ว",
    contact_ask: "ต้องการให้ทีมช่วยเรื่องอะไรคะ",
    contact_got: "ได้รับข้อความแล้วค่ะ ทีมจะรีบตอบกลับนะคะ",
    tm30_room: "TM30 ของห้องไหนคะ",
    tm30_need: "ต้องการให้ช่วยเรื่อง TM30 อย่างไรคะ",
    tm30_got: "ได้รับแล้วค่ะ ส่งคำขอ TM30 ให้ทีมแล้ว",
    repair_problem: "ต้องซ่อมอะไรคะ",
    repair_photo: "ส่งรูปปัญหาได้เลยค่ะ ถ้าไม่มีรูป กดข้ามรูป",
    repair_got: "ได้รับแล้วค่ะ ส่งเรื่องซ่อมให้ทีมแล้ว",
    lease_choice: "ต้องการให้ช่วยเรื่องไหนคะ",
    lease_detail: "ห้องไหน และอยากให้ทีมรู้อะไรเพิ่มคะ",
    lease_got: "ได้รับแล้วค่ะ ส่งให้ทีมแล้ว",
    please_wait: "รอสักครู่นะคะ ทีม Bangkok Rent Now จะรีบตอบกลับ",
    ceo_checking: "ทีมกำลังตรวจสอบเรื่องนี้อยู่ และจะยืนยันให้เร็วๆ นี้ค่ะ",
    team_check: "ทีมจะตรวจสอบและติดต่อกลับโดยเร็วค่ะ",
    photo_thanks: "ขอบคุณสำหรับรูปค่ะ ทีมได้รับแล้ว",
    escalate: "เรื่องนี้ฉันตอบแทนหรือให้ข้อมูลเจ้าของห้องไม่ได้ค่ะ ส่งให้ทีมแล้ว ทีมจะติดต่อกลับนะคะ",
    sheet_needed: "รายการห้องจริงยังไม่ได้เชื่อมในแชทนี้ จึงบอกราคาหรือห้องให้ไม่ได้ค่ะ แจ้งทีมให้ช่วยเช็คแล้ว",
    sheet_down: "ตอนนี้เปิดรายการห้องไม่ได้ จึงไม่เดาราคาหรือห้องว่างค่ะ แจ้งทีมแล้ว",
    cancelled_flow: "ได้ค่ะ ยกเลิกขั้นตอนนั้นแล้ว เลือกเมนูใหม่ได้เลย",
    reask: "ยังต้องการคำตอบของคำถามล่าสุดค่ะ",
    phone_retry: "ส่งเบอร์โทรที่ติดต่อได้ให้ทีมหน่อยค่ะ",
    profile_customerName: "ขอชื่อผู้ติดต่อค่ะ",
    profile_nationality: "สัญชาติอะไรคะ",
    profile_age: "อายุเท่าไหร่คะ",
    profile_visaType: "ใช้วีซ่าอะไรคะ เช่น ท่องเที่ยว เรียน หรือทำงาน",
    profile_gender: "เพศอะไรคะ",
    profile_people: "จะเข้าอยู่กี่คนคะ",
    profile_relationship: "ผู้เข้าอยู่เกี่ยวข้องกันอย่างไรคะ เช่น คนเดียว คู่ แฟน เพื่อน หรือครอบครัว",
    profile_smoke: "สูบบุหรี่ไหมคะ",
    profile_career: "ทำงานอะไรคะ",
    profile_company: "อยู่บริษัทหรือโรงเรียนไหนคะ ถ้าไม่มี พิมพ์ว่าไม่มี",
    profile_pets: "จะนำสัตว์เลี้ยงมาด้วยไหมคะ",
    profile_moveIn: "ต้องการย้ายเข้าวันไหนคะ",
    profile_contractLength: "อยากทำสัญญา นานเท่าไหร่คะ เช่น 6 เดือน หรือ 1 ปี",
    profile_phone: "ขอเบอร์โทรศัพท์ค่ะ",
    qr_more_budget: "เพิ่มงบ",
    qr_another_area: "ทำเลอื่น",
    qr_another_type: "เปลี่ยนแบบห้อง",
    qr_see: "ดูห้อง {price}",
    qr_talk: "คุยกับทีม",
    qr_any_area: "ทุกทำเล",
    qr_any_type: "ทุกแบบ",
    qr_skip_photo: "ข้ามรูป",
    qr_yes: "ใช่",
    qr_no: "ไม่",
    lease_renewal: "ต่อสัญญา",
    lease_question: "ถามเรื่องสัญญา",
    lease_moveout: "ย้ายออก",
    type_studio: "สตูดิโอ",
    type_1br: "1 ห้องนอน",
    type_2br: "2 ห้องนอน",
    type_3br: "3 ห้องนอน",
    group_room: "บันทึกห้อง {condo} ยูนิต {unit} แล้ว",
    group_rent: "บันทึกค่าเช่า {key}: {value} แล้ว",
    group_rent_show: "ข้อมูลค่าเช่า:\n{summary}",
    group_bank: "บันทึกบัญชีแล้ว",
    group_bank_clear: "ลบบัญชีแล้ว",
    group_qr_wait: "ส่งรูป QR มาได้เลย",
    group_qr_saved: "บันทึกรูป QR แล้ว",
    group_qr_clear: "ลบรูป QR แล้ว",
    group_tenant: "บันทึกผู้เช่า {name} แล้ว",
    group_owner: "บันทึกเจ้าของ {name} แล้ว",
    group_paid: "บันทึกรูปล่าสุดว่าชำระแล้ว",
    group_not_slip: "บันทึกว่ารูปล่าสุดไม่ใช่สลิป",
    group_no_slip: "ยังไม่มีรูปให้ตรวจ",
    group_slip_in: "ได้รับรูปแล้ว ตอบ ✅ Paid หรือ ❌ Not a slip",
    view_post: "ดูโพสต์",
    book_viewing: "จองเข้าชม",
  },
  my: {
    lang_prompt: "Bangkok Rent Now မှ ကြိုဆိုပါတယ်။ ဘာသာစကား ရွေးချယ်ပေးပါ။",
    lang_set: "မြန်မာလို ပြန်ပေးပါမယ်။",
    find_area: "ဘယ်ဧရိယာ သို့မဟုတ် ဘယ်ဘူတာ လိုချင်ပါသလဲ။",
    find_station: "ဘယ်ဘူတာကို ပိုကြိုက်ပါသလဲ။",
    all_sukhumvit: "Sukhumvit အားလုံး",
    all_sathorn: "Sathorn အားလုံး",
    all_rama9: "Rama 9 အားလုံး",
    all_ratchada: "Ratchada အားလုံး",
    all_ari: "Ari အားလုံး",
    all_bangna: "Bang Na အားလုံး",
    welcome_find: "မင်္ဂလာပါ။ ဘယ် BTS/MRT ဧရိယာ လိုချင်ပါသလဲ။",
    menu_find: "အခန်းရှာ",
    menu_viewing: "ချိန်းကြည့်",
    menu_contact: "ဆက်သွယ်မည်",
    find_budget: "တစ်လ ငှားရမ်းခ အများဆုံး ဘယ်လောက်လဲ။ 20000 သို့မဟုတ် 20k လို့ ရိုက်နိုင်ပါတယ်။",
    find_type: "ဘယ်အခန်းအမျိုးအစား လိုချင်ပါသလဲ။",
    find_contract: "စာချုပ် ဘယ်လောက် လိုပါသလဲ။ ၁ နှစ်စာချုပ် (1 Year) သို့မဟုတ် ၆ လစာချုပ် (6 Months)",
    contract_1y: "၁ နှစ်စာချုပ် 1 Year",
    contract_6m: "၆လစာချုပ် (6 Months)",
    find_six_month: "ဘန်ကောက်ကွန်ဒို အများစုက ၁ နှစ်စာချုပ် လိုပါတယ်။ ကြိုက်တဲ့အခန်းကို ၆ လရမရ အဖွဲ့က စစ်ပေးပါမယ်။",
    qr_pets: "🐾 တိရစ္ဆာန်မွေးခွင့်",
    find_pets_area: "🐾 Pet-friendly (တိရစ္ဆာန်မွေးခွင့်). ဘယ် BTS/MRT ဧရိယာ လိုချင်ပါသလဲ။",
    find_pets_other: "အဲဒီအတိအကျ ရှာတာနဲ့ ကိုက်တဲ့ တိရစ္ဆာန်မွေးခွင့် အခန်း ၁၄ ရက်အတွင်း မရှိသေးပါ။ မကြာသေးခင်က ကြေညာထားတဲ့ တခြားအခန်းတွေပါ။",
    find_pets_none: "၁၄ ရက်အတွင်း ကြေညာထားတဲ့ တိရစ္ဆာန်မွေးခွင့် အခန်း မရှိသေးပါ။ အဖွဲ့ကို စစ်ပေးဖို့ ပြောထားပါတယ်။",
    find_intro: "ကိုက်ညီတဲ့ လက်ရှိကြေညာထားတဲ့ အခန်းတွေပါ။",
    find_none: "{what} နဲ့ ကိုက်ညီတဲ့ ကြေညာထားသေးတဲ့ အခန်း မရှိသေးပါဘူး။ အဖွဲ့ကို အခန်းတောင်းချက် ပို့ပြီးပါပြီ။",
    find_low: "ကျွန်ုပ်တို့ အခန်းတွေက {price} က စပါတယ်။ ဒီဘတ်ဂျက်နဲ့ ကိုက်တဲ့ ကြေညာထားတဲ့ အခန်း မရှိသေးပါဘူး။",
    find_nearby: "{station} မှာ ဒီဘတ်ဂျက်နဲ့ ကြေညာထားတဲ့ အခန်း မရှိသေးပါ။ {zone} ထဲက အနီးအနား ဘူတာတွေပါ ({stops})။",
    find_nearby_zone: "{station} မှာ ဒီဘတ်ဂျက်နဲ့ ကြေညာထားတဲ့ အခန်း မရှိသေးပါ။ {zone} ထဲက တခြားအခန်းတွေပါ။",
    find_more_none: "ဒီရှာဖွေမှုအတွက် အဲဒီဘတ်ဂျက်ထက် ပိုတဲ့ ကြေညာထားတဲ့ အခန်း မရှိပါဘူး။",
    find_floor_intro: "လက်ရှိ ကြေညာထားတဲ့ အနိမ့်ဆုံးအခန်းတွေက {price} က စပါတယ်။",
    viewing_room: "ဘယ်အခန်းကို ကြည့်ချင်ပါသလဲ။ ကွန်ဒိုအမည် ပို့ပေးပါ။",
    viewing_room_bad: "အဲဒီကွန်ဒိုကို လက်ရှိကြေညာချက်ထဲမှာ မတွေ့ပါဘူး။ တခြားအမည် ပို့ပေးပါ။",
    viewing_room_many: "အမည်ဆင်တဲ့ အခန်းအချို့ ရှိပါတယ်။ တစ်ခု ရွေးပေးပါ။",
    viewing_time: "{condo} ကို ဘယ်အချိန်တွေ ကြည့်ချင်ပါသလဲ။ တစ်ခုထက်ပို ပို့နိုင်ပါတယ်။",
    viewing_details_intro: "ကြည့်ရှုချိန် အတည်ပြုနိုင်အောင် အောက်က အချက်အလက်တွေကို ကူးပြီး ဖြည့်ပေးပါ။",
    viewing_details_remind: "အပေါ်က ပုံစံထဲမှာ အချက်အလက်တွေ ဖြည့်ပေးပါ။ ကြည့်ရှုချိန် အတည်ပြုပေးပါမယ်။",
    viewing_got: "ကျေးဇူးတင်ပါတယ်။ {condo} ကို {time} ကြည့်မယ့် တောင်းဆိုချက် လက်ခံရရှိပါပြီ။ အဖွဲ့က ပိုင်ရှင်နဲ့ အတည်ပြုပေးပါမယ်။",
    viewing_confirmed: "ကြည့်ရှုမယ့် အချိန် အတည်ပြုပြီးပါပြီ။\n{condo}\nအချိန်: {time}\nမြေပုံ: {map}",
    viewing_other: "အဖွဲ့က အဲဒီအချိန် မရနိုင်ပါဘူး။ တခြား ဘယ်အချိန် အဆင်ပြေပါသလဲ။",
    viewing_unavailable_intro: "အဲဒီအခန်းကို လောလောဆယ် ကြည့်လို့ မရသေးပါဘူး။ နီးစပ်တဲ့ ကြေညာထားတဲ့ အခန်းတွေပါ။",
    viewing_unavailable_none: "အဲဒီအခန်းကို လောလောဆယ် ကြည့်လို့ မရသေးပါဘူး။ နီးစပ်တဲ့ ကြေညာထားတဲ့ အခန်းလည်း မရှိသေးပါဘူး။ အဖွဲ့က ဆက်ရှာပေးပါမယ်။",
    viewing_cancel: "ကြည့်ရှုမှု တောင်းဆိုချက်ကို ပယ်ဖျက်ပြီး အဖွဲ့ကို ပြောပြီးပါပြီ။",
    viewing_change_ask: "အချိန်အသစ် ဘယ်အချိန်လဲ။ အချိန်ပြောင်းချင်ကြောင်း အဖွဲ့ကို ပြောပြီးပါပြီ။",
    viewing_change_got: "ကျေးဇူးတင်ပါတယ်။ အချိန်အသစ် ({time}) ကို အဖွဲ့ဆီ ပို့ပြီးပါပြီ။",
    contact_ask: "အဖွဲ့ကို ဘာကူညီပေးရမလဲ။",
    contact_got: "လက်ခံရရှိပါပြီ။ အဖွဲ့က မက်ဆေ့ချ်ကို မြင်ပြီး ပြန်ဖြေပါမယ်။",
    tm30_room: "TM30 က ဘယ်အခန်းအတွက်လဲ။",
    tm30_need: "TM30 အတွက် ဘာလိုအပ်ပါသလဲ။",
    tm30_got: "လက်ခံရရှိပါပြီ။ TM30 တောင်းဆိုချက်ကို အဖွဲ့ဆီ ပို့ပြီးပါပြီ။",
    repair_problem: "ဘာကို ပြင်ဆင်ရမလဲ။",
    repair_photo: "ပြဿနာရဲ့ ဓာတ်ပုံ ပို့ပေးပါ။ မပို့နိုင်ရင် ဓာတ်ပုံကျော်မယ် ကို နှိပ်ပါ။",
    repair_got: "လက်ခံရရှိပါပြီ။ ပြင်ဆင်မှု တောင်းဆိုချက်ကို အဖွဲ့ဆီ ပို့ပြီးပါပြီ။",
    lease_choice: "ဘာကို ကူညီပေးရမလဲ။",
    lease_detail: "ဘယ်အခန်းလဲ၊ အဖွဲ့ သိထားသင့်တာ ဘာရှိသလဲ။",
    lease_got: "လက်ခံရရှိပါပြီ။ အဖွဲ့ဆီ ပို့ပြီးပါပြီ။",
    please_wait: "ခဏစောင့်ပေးပါ။ Bangkok Rent Now အဖွဲ့က မကြာခင် ပြန်ဖြေပါမယ်။",
    ceo_checking: "အဖွဲ့က ဒီအချက်ကို စစ်ဆေးနေပါတယ်။ မကြာခင် အတည်ပြုပြီး ပြန်ပြောပါမယ်။",
    team_check: "အဖွဲ့က စစ်ဆေးပြီး မကြာခင် ပြန်ဆက်သွယ်ပါမယ်။",
    photo_thanks: "ဓာတ်ပုံအတွက် ကျေးဇူးတင်ပါတယ်။ အဖွဲ့ ရရှိပါပြီ။",
    escalate: "ဒါကို ကျွန်မ ဆုံးဖြတ်ပေးလို့ မရပါဘူး၊ ပိုင်ရှင်ရဲ့ အချက်အလက်လည်း မပေးနိုင်ပါဘူး။ အဖွဲ့ကို ပို့ပြီးပါပြီ၊ သူတို့ ပြန်ဖြေပါမယ်။",
    sheet_needed: "ဒီချတ်မှာ လက်ရှိအခန်းစာရင်း မချိတ်ရသေးလို့ အခန်းနဲ့ ဈေးနှုန်း မပြောနိုင်ပါဘူး။ အဖွဲ့ကို စစ်ပေးဖို့ ပြောထားပါတယ်။",
    sheet_down: "အခန်းစာရင်းကို အခု မဖွင့်နိုင်လို့ ဈေးနှုန်းနဲ့ အခန်းလွတ်ကို မခန့်မှန်းပါဘူး။ အဖွဲ့ကို ပြောထားပါတယ်။",
    cancelled_flow: "ရပါပြီ။ အဲဒီအဆင့်ကို ရပ်လိုက်ပါပြီ။ မီနူးကနေ ပြန်စနိုင်ပါတယ်။",
    reask: "နောက်ဆုံးမေးခွန်းအတွက် အဖြေ လိုအပ်ပါသေးတယ်။",
    phone_retry: "ဆက်သွယ်လို့ရတဲ့ ဖုန်းနံပါတ် ပို့ပေးပါ။",
    profile_customerName: "အမည် ပြောပြပါ။",
    profile_nationality: "နိုင်ငံသား ဘာလဲ။",
    profile_age: "အသက် ဘယ်လောက်လဲ။",
    profile_visaType: "ဘယ်ဗီဇာလဲ။ ဥပမာ ခရီးသွား၊ ကျောင်းသား၊ အလုပ်။",
    profile_gender: "ကျား/မ ပြောပြပါ။",
    profile_people: "အခန်းထဲ ဘယ်နှစ်ယောက် နေမလဲ။",
    profile_relationship: "နေမယ့်သူတွေ ဘယ်လို ဆက်နွယ်လဲ။ ဥပမာ တစ်ယောက်တည်း၊ စုံတွဲ၊ သူငယ်ချင်း၊ မိသားစု။",
    profile_smoke: "ဆေးလိပ် သောက်ပါသလား။",
    profile_career: "ဘာအလုပ် လုပ်ပါသလဲ။",
    profile_company: "ဘယ်ကုမ္ပဏီ သို့မဟုတ် ကျောင်းလဲ။ မရှိရင် မရှိဘူး လို့ ပြောပါ။",
    profile_pets: "အိမ်မွေးတိရစ္ဆာန် ယူလာမလား။",
    profile_moveIn: "ဘယ်နေ့ ပြောင်းဝင်မလဲ။",
    profile_contractLength: "စာချုပ် ဘယ်လောက်ကြာချင်ပါသလဲ။ ဥပမာ ၆ လ သို့မဟုတ် ၁ နှစ်။",
    profile_phone: "ဖုန်းနံပါတ် ပို့ပေးပါ။",
    qr_more_budget: "ဘတ်ဂျက်တိုး",
    qr_another_area: "နောက်ဧရိယာ",
    qr_another_type: "အခန်းအမျိုးအစား",
    qr_see: "{price} ခန်း",
    qr_talk: "အဖွဲ့နှင့်ပြော",
    qr_any_area: "ဘယ်နေရာမဆို",
    qr_any_type: "ဘာအမျိုးအစားမဆို",
    qr_skip_photo: "ဓာတ်ပုံကျော်",
    qr_yes: "ဟုတ်",
    qr_no: "မဟုတ်",
    lease_renewal: "စာချုပ်သက်တမ်းတိုး",
    lease_question: "စာချုပ်မေးခွန်း",
    lease_moveout: "ပြောင်းရွှေ့",
    type_studio: "စတူဒီယို",
    type_1br: "၁ အိပ်",
    type_2br: "၂ အိပ်",
    type_3br: "၃ အိပ်",
    group_room: "အခန်း {condo}၊ ယူနစ် {unit} သိမ်းပြီးပါပြီ။",
    group_rent: "ငှားရမ်းခ {key}: {value} သိမ်းပြီးပါပြီ။",
    group_rent_show: "ငှားရမ်းခ မှတ်တမ်း:\n{summary}",
    group_bank: "ဘဏ်အချက်အလက် သိမ်းပြီးပါပြီ။",
    group_bank_clear: "ဘဏ်အချက်အလက် ဖျက်ပြီးပါပြီ။",
    group_qr_wait: "QR ပုံကို နောက်တစ်ဆင့် ပို့ပါ။",
    group_qr_saved: "QR ပုံ သိမ်းပြီးပါပြီ။",
    group_qr_clear: "QR ပုံ ဖျက်ပြီးပါပြီ။",
    group_tenant: "ငှားရမ်းသူ {name} သိမ်းပြီးပါပြီ။",
    group_owner: "ပိုင်ရှင် {name} သိမ်းပြီးပါပြီ။",
    group_paid: "နောက်ဆုံးပုံကို ငွေရှင်းပြီးဟု မှတ်ထားပါပြီ။",
    group_not_slip: "နောက်ဆုံးပုံကို စလစ်မဟုတ်ဟု မှတ်ထားပါပြီ။",
    group_no_slip: "စစ်ရန် ဓာတ်ပုံ မရှိသေးပါ။",
    group_slip_in: "ဓာတ်ပုံ ရပါပြီ။ ✅ Paid သို့မဟုတ် ❌ Not a slip လို့ ပြန်ပါ။",
    view_post: "ပို့စ်ကြည့်",
    book_viewing: "ချိန်းကြည့်",
  },
};

export function t(lang: Lang | null | undefined, key: string, vars: Record<string, string> = {}): string {
  const table = DICT[lang || "en"] || DICT.en;
  let text = table[key] || DICT.en[key] || key;
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, value);
  }
  return text;
}

const MENU_PATTERNS: { action: string; pattern: RegExp }[] = [
  {
    action: "find",
    pattern: /^(?:find(?:\s+a)?\s+rooms?|fine\s+rooms?|search\s+rooms?|room|ดูห้อง|หาห้อง|ค้นหาห้อง|အခန်းရှာ(?:မည်|မယ်)?)[.!?]?$/i,
  },
  { action: "viewing", pattern: /^(book( a)? viewing|viewing|จอง(เข้า)?ชม(ห้อง)?|ချိန်းကြည့်|ကြည့်မည်)$/i },
  { action: "contact", pattern: /^(contact( agent)?|talk to (the )?team|ติดต่อ(เอเจนต์|ทีม)?|ဆက်သွယ်မည်|အေးဂျင့်)$/i },
  { action: "tm30", pattern: /^(tm\s*30|ทีเอ็ม\s*30|တီအမ်\s*30)$/i },
  { action: "repairs", pattern: /^(repairs?|fix|ซ่อม(แซม)?|ပြင်ဆင်)$/i },
  { action: "lease", pattern: /^(lease( &| and)? move-?out|lease|สัญญา|ย้ายออก|စာချုပ်|ပြောင်းရွှေ့)$/i },
];

export function menuActionFromText(text: string): string | null {
  const trimmed = text.trim();
  for (const item of MENU_PATTERNS) {
    if (item.pattern.test(trimmed)) return item.action;
  }
  return null;
}

/** Explicit room-finder phrases that also choose the session language. */
export function languageForFindCommand(text: string): Lang | null {
  const trimmed = text.trim().replace(/[.!?]+$/g, "").trim();
  if (/^find a room$/i.test(trimmed)) return "en";
  if (trimmed === "အခန်းရှာမယ်" || trimmed === "အခန်းရှာမည်") return "my";
  if (trimmed === "หาห้อง") return "th";
  return null;
}

export function isGreeting(text: string): boolean {
  const cleaned = text
    .trim()
    .replace(/^[\s!.?~。"'“”]+/g, "")
    .replace(/[\s!.?~。"'“”]+$/g, "")
    .trim();
  if (!cleaned) return false;
  return /^(?:h+i+|h+e+y+|h+e+l+o+|yo|start|menu|good\s+(?:morning|afternoon|evening)|မင်္ဂလာပါ|ဟယ်လို|ဟာလို|สวัสดี(?:ครับ|ค่ะ|คะ|คับ)?|หวัดดี)$/i.test(
    cleaned,
  );
}

export function isCustomerQuestion(text: string): boolean {
  return /[?]/.test(text) || /^(?:how|what|why|when|where|who|can|could|please|do|does|is|are)\b/i.test(text.trim());
}

export function isLanguageCommand(text: string): boolean {
  return /^(language|lang|ဘာသာ|ဘာသာစကား|ဘာသာပြောင်း|ภาษา|เปลี่ยนภาษา)$/i.test(text.trim());
}

export function parseLangChoice(text: string): Lang | null {
  const raw = text.trim();
  const s = raw.toLowerCase();
  if (!s) return null;
  if (/^(en|english)$/.test(s) || s.includes("english") || raw.includes("🇬🇧")) return "en";
  if (/^(th|thai)$/.test(s) || s.includes("thai") || raw.includes("ไทย") || raw.includes("🇹🇭")) return "th";
  if (/^(my|mm|burmese|myanmar)$/.test(s) || raw.includes("မြန်မာ") || raw.includes("🇲🇲")) return "my";
  return null;
}

export function isCancel(text: string): boolean {
  return /^(cancel|stop|ยกเลิก|ပယ်ဖျက်|မလုပ်တော့ဘူး)$/i.test(text.trim());
}

export function isChangeTime(text: string): boolean {
  return /^(change time|change the time|เปลี่ยนเวลา|ပြောင်းချိန်|အချိန်ပြောင်း)$/i.test(text.trim());
}

export function isSkipPhoto(text: string): boolean {
  return /^(skip|skip photo|no photo|ไม่มีรูป|ข้ามรูป|ဓာတ်ပုံမရှိ|ဓာတ်ပုံကျော်)$/i.test(text.trim());
}

export function isAnyArea(text: string): boolean {
  return /^(any|anywhere|any area|skip|ไม่จำกัด|ทำเลไหนก็ได้|ဘယ်နေရာမဆို)$/i.test(text.trim());
}

export function shouldEscalate(text: string): boolean {
  return /negotiat|discount|cheaper|lower the (price|rent)|owner('s|s)? (phone|contact|number|line)|contact (the )?owner|landlord|commission|lawsuit|lawyer|refund|deposit dispute|ส่วนลด|ลดราคา|เบอร์เจ้าของ|ติดต่อเจ้าของ|เจ้าของห้อง|ညှိနှိုင်း|လျှော့ဈေး|ပိုင်ရှင်ဖုန်း|ပိုင်ရှင်ကို ဆက်သွယ်/i.test(
    text,
  );
}

export function leaseChoiceFromText(text: string): "renewal" | "question" | "moveout" | null {
  const s = text.trim().toLowerCase();
  if (/renew|ต่อสัญญา|သက်တမ်းတိုး/.test(s)) return "renewal";
  if (/move|ย้ายออก|ပြောင်းရွှေ့/.test(s)) return "moveout";
  if (/question|สัญญา|စာချုပ်|lease/.test(s)) return "question";
  return null;
}
