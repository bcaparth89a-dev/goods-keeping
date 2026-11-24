export type MasterKind = "goods" | "contacts";
export type GoodsUnit = "CRATE" | "BOX";
export type ContactType = "CUSTOMER" | "SUPPLIER" | "BOTH" | "WORKER" | "OTHER";

export interface MasterOption {
  id: string;
  name: string;
  unit?: GoodsUnit | null;
  mobile?: string | null;
  serialNumber: number;
  stock?: { quantities: Array<{ unit: GoodsUnit | "stockUnitsUnspecified"; quantity: number }>; weight: number; supplier: string; firstLot: string; lotCount: number };
  note?: string | null;
  address?: string | null;
  state?: string | null;
  type?: ContactType | null;
  otherType?: string | null;
}

export type MasterRecord = MasterOption;

export interface MasterOptions {
  goods: MasterOption[];
  contacts: MasterOption[];
}

export const indianStates = {
  AN: ["Andaman and Nicobar Islands", "આંદામાન અને નિકોબાર ટાપુઓ", "अंडमान और निकोबार द्वीपसमूह"],
  AP: ["Andhra Pradesh", "આંધ્ર પ્રદેશ", "आंध्र प्रदेश"],
  AR: ["Arunachal Pradesh", "અરુણાચલ પ્રદેશ", "अरुणाचल प्रदेश"],
  AS: ["Assam", "આસામ", "असम"],
  BR: ["Bihar", "બિહાર", "बिहार"],
  CH: ["Chandigarh", "ચંડીગઢ", "चंडीगढ़"],
  CG: ["Chhattisgarh", "છત્તીસગઢ", "छत्तीसगढ़"],
  DH: ["Dadra and Nagar Haveli and Daman and Diu", "દાદરા અને નગર હવેલી અને દમણ અને દીવ", "दादरा और नगर हवेली और दमन और दीव"],
  DL: ["Delhi", "દિલ્હી", "दिल्ली"],
  GA: ["Goa", "ગોવા", "गोवा"],
  GJ: ["Gujarat", "ગુજરાત", "गुजरात"],
  HR: ["Haryana", "હરિયાણા", "हरियाणा"],
  HP: ["Himachal Pradesh", "હિમાચલ પ્રદેશ", "हिमाचल प्रदेश"],
  JK: ["Jammu and Kashmir", "જમ્મુ અને કાશ્મીર", "जम्मू और कश्मीर"],
  JH: ["Jharkhand", "ઝારખંડ", "झारखंड"],
  KA: ["Karnataka", "કર્ણાટક", "कर्नाटक"],
  KL: ["Kerala", "કેરળ", "केरल"],
  LA: ["Ladakh", "લદ્દાખ", "लद्दाख"],
  LD: ["Lakshadweep", "લક્ષદ્વીપ", "लक्षद्वीप"],
  MP: ["Madhya Pradesh", "મધ્ય પ્રદેશ", "मध्य प्रदेश"],
  MH: ["Maharashtra", "મહારાષ્ટ્ર", "महाराष्ट्र"],
  MN: ["Manipur", "મણિપુર", "मणिपुर"],
  ML: ["Meghalaya", "મેઘાલય", "मेघालय"],
  MZ: ["Mizoram", "મિઝોરમ", "मिज़ोरम"],
  NL: ["Nagaland", "નાગાલૅન્ડ", "नागालैंड"],
  OD: ["Odisha", "ઓડિશા", "ओडिशा"],
  PY: ["Puducherry", "પુડુચેરી", "पुदुचेरी"],
  PB: ["Punjab", "પંજાબ", "पंजाब"],
  RJ: ["Rajasthan", "રાજસ્થાન", "राजस्थान"],
  SK: ["Sikkim", "સિક્કિમ", "सिक्किम"],
  TN: ["Tamil Nadu", "તમિલનાડુ", "तमिलनाडु"],
  TS: ["Telangana", "તેલંગાણા", "तेलंगाना"],
  TR: ["Tripura", "ત્રિપુરા", "त्रिपुरा"],
  UP: ["Uttar Pradesh", "ઉત્તર પ્રદેશ", "उत्तर प्रदेश"],
  UK: ["Uttarakhand", "ઉત્તરાખંડ", "उत्तराखंड"],
  WB: ["West Bengal", "પશ્ચિમ બંગાળ", "पश्चिम बंगाल"],
} as const;
