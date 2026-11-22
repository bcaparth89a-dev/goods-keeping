"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ArrowNavigationHelp } from "@help/arrow-navigation-help";
import { ContextualHelp, type HelpCopy } from "@help/contextual-help";

const topics = {
  "dashboard": [
    [
      "Dashboard",
      "ડૅશબોર્ડ",
      "डैशबोर्ड"
    ],
    [
      "Review registered businesses, user accounts and recent admin activity.",
      "નોંધાયેલા વ્યવસાયો, વપરાશકર્તા ખાતાં અને તાજેતરની સંચાલક પ્રવૃત્તિ જુઓ.",
      "पंजीकृत व्यवसाय, उपयोगकर्ता खाते और हाल की व्यवस्थापक गतिविधि देखें।"
    ]
  ],
  "business": [
    [
      "Businesses",
      "વ્યવસાયો",
      "व्यवसाय"
    ],
    [
      "Find a business by name or code and inspect its account, users and status.",
      "નામ કે કોડથી વ્યવસાય શોધીને તેનું ખાતું, વપરાશકર્તાઓ અને સ્થિતિ જુઓ.",
      "नाम या कोड से व्यवसाय खोजें और उसका खाता, उपयोगकर्ता और स्थिति देखें।"
    ]
  ],
  "registration": [
    [
      "Business registration",
      "વ્યવસાય નોંધણી",
      "व्यवसाय पंजीकरण"
    ],
    [
      "Enter the business information and initial owner details to register a company.",
      "કંપની નોંધવા વ્યવસાય અને પ્રથમ માલિકની વિગતો દાખલ કરો.",
      "कंपनी पंजीकृत करने के लिए व्यवसाय और पहले मालिक की जानकारी भरें।"
    ]
  ],
  "users": [
    [
      "User accounts",
      "વપરાશકર્તા ખાતાં",
      "उपयोगकर्ता खाते"
    ],
    [
      "Search and manage the users assigned to each business. Open a user to inspect account details.",
      "વ્યવસાય સાથે જોડાયેલા વપરાશકર્તાઓ શોધો અને સંભાળો. ખાતાની વિગતો જોવા વપરાશકર્તાને ખોલો.",
      "हर व्यवसाय के उपयोगकर्ता खोजें और प्रबंधित करें। खाते का विवरण देखने के लिए उपयोगकर्ता खोलें।"
    ]
  ],
  "role": [
    [
      "Role and permissions",
      "ભૂમિકા અને પરવાનગીઓ",
      "भूमिका और अनुमतियाँ"
    ],
    [
      "The account role determines which portal and sections a user can access. Review any assigned module permissions before saving.",
      "ખાતાની ભૂમિકા પરથી વપરાશકર્તા કયા પોર્ટલ અને વિભાગો જોઈ શકે તે નક્કી થાય છે. સાચવતાં પહેલાં વિભાગની પરવાનગીઓ તપાસો.",
      "खाते की भूमिका तय करती है कि उपयोगकर्ता कौन-सा पोर्टल और अनुभाग खोल सकता है। सहेजने से पहले मॉड्यूल की अनुमतियाँ जाँचें।"
    ]
  ],
  "status": [
    [
      "Account status",
      "ખાતાની સ્થિતિ",
      "खाते की स्थिति"
    ],
    [
      "Review the current status before suspending or reactivating access.",
      "ઍક્સેસ સ્થગિત કે ફરી ચાલુ કરતાં પહેલાં હાલની સ્થિતિ તપાસો.",
      "पहुँच निलंबित या फिर सक्रिय करने से पहले वर्तमान स्थिति जाँचें।"
    ]
  ],
  "audit": [
    [
      "Audit log",
      "ઑડિટ નોંધ",
      "ऑडिट लॉग"
    ],
    [
      "Find a recorded administrative action by business, module or keyword. Inspect its actor and time for context.",
      "વ્યવસાય, વિભાગ અથવા શબ્દથી સંચાલકની નોંધ શોધો. કોણે અને ક્યારે કર્યું તે તપાસો.",
      "व्यवसाय, मॉड्यूल या शब्द से दर्ज प्रशासनिक कार्रवाई खोजें। कार्रवाई करने वाला व्यक्ति और समय देखें।"
    ]
  ],
  "profile": [
    [
      "Admin account",
      "સંચાલક ખાતું",
      "व्यवस्थापक खाता"
    ],
    [
      "Review and update the contact details on your own administrator account.",
      "તમારા સંચાલક ખાતાની સંપર્ક વિગતો જુઓ અને સુધારો.",
      "अपने व्यवस्थापक खाते की संपर्क जानकारी देखें और अपडेट करें।"
    ]
  ],
  "password": [
    [
      "Password",
      "પાસવર્ડ",
      "पासवर्ड"
    ],
    [
      "Enter your current password to confirm the change, then enter and confirm the new password.",
      "બદલાવ માટે હાલનો પાસવર્ડ લખો. પછી નવો પાસવર્ડ લખીને તેની પુષ્ટિ કરો.",
      "बदलाव की पुष्टि के लिए वर्तमान पासवर्ड भरें, फिर नया पासवर्ड भरें और उसकी पुष्टि करें।"
    ]
  ],
  "code": [
    [
      "Business code",
      "વ્યવસાય કોડ",
      "व्यवसाय कोड"
    ],
    [
      "Use the business code to distinguish businesses with similar names and find the correct account.",
      "સરખા નામ ધરાવતા વ્યવસાયોને ઓળખવા અને યોગ્ય ખાતું શોધવા કોડ વાપરો.",
      "मिलते-जुलते नाम वाले व्यवसायों में अंतर करने और सही खाता ढूँढने के लिए कोड का उपयोग करें।"
    ]
  ]
,
  registrationPassword: [["Initial password","પ્રારંભિક પાસવર્ડ","प्रारंभिक पासवर्ड"],["Choose the initial password for this account and share it securely with the assigned user.","આ ખાતા માટે પ્રારંભિક પાસવર્ડ પસંદ કરો અને સંબંધિત વપરાશકર્તાને સુરક્ષિત રીતે આપો.","इस खाते का प्रारंभिक पासवर्ड चुनें और संबंधित उपयोगकर्ता को सुरक्षित ढंग से दें।"]],
  loginId: [["Login ID","લૉગિન આઈડી","लॉगिन आईडी"],["Use the email address this person will enter when signing in.","સાઇન ઇન કરતી વખતે આ વ્યક્તિ જે ઇમેઇલ દાખલ કરશે તે વાપરો.","वह ईमेल पता भरें जिसे यह व्यक्ति साइन इन करते समय इस्तेमाल करेगा।"]],
  businessContact: [["Business contact details","વ્યવસાયની સંપર્ક વિગતો","व्यवसाय की संपर्क जानकारी"],["Use the business contact information for office communication and to identify the registered location.","ઓફિસ સાથે સંપર્ક અને નોંધાયેલ સ્થળ ઓળખવા વ્યવસાયની સંપર્ક વિગતો વાપરો.","कार्यालय से संपर्क और पंजीकृत स्थान की पहचान के लिए व्यवसाय की संपर्क जानकारी भरें।"]],
  userBusiness: [["Assigned business","સોંપાયેલ વ્યવસાય","सौंपा गया व्यवसाय"],["Owners and accounting partners belong to the selected business. Confirm the business code before saving.","માલિકો અને હિસાબી ભાગીદારો પસંદ કરેલા વ્યવસાય સાથે જોડાય છે. સાચવતાં પહેલાં વ્યવસાયનો કોડ તપાસો.","मालिक और लेखा साझेदार चुने गए व्यवसाय से जुड़ते हैं। सहेजने से पहले व्यवसाय कोड जाँचें।"]],
  auditFilter: [["Audit filters","ઑડિટ ફિલ્ટર","ऑडिट फ़िल्टर"],["Apply the selected filters to narrow the audit records before opening a specific action.","કોઈ ચોક્કસ કાર્યવાહી ખોલતાં પહેલાં પસંદ કરેલા ફિલ્ટરથી ઑડિટ નોંધો ઓછી કરો.","किसी कार्रवाई को खोलने से पहले चुने हुए फ़िल्टर लगाकर ऑडिट रिकॉर्ड सीमित करें।"]]
} as const satisfies Record<string, readonly [HelpCopy,HelpCopy]>;

const LanguageContext = createContext<{language:number;select:(value:number)=>void}>({ language:0, select:()=>undefined });

export function AdminHelpProvider({ children }: { children:ReactNode }) {
  const [language,setLanguage] = useState(0);
  useEffect(()=>{
    const saved = localStorage.getItem("gk-admin-help-language");
    if (saved === "1" || saved === "2") setLanguage(Number(saved));
  },[]);
  function select(value:number) {
    setLanguage(value);
    localStorage.setItem("gk-admin-help-language",String(value));
  }
  return <LanguageContext.Provider value={{language,select}}>{children}</LanguageContext.Provider>;
}

export function AdminHelpLanguage() {
  const { language,select } = useContext(LanguageContext);
  return <label className="inline-flex items-center gap-2 text-xs text-[#123D63]">
    {["Help language","મદદની ભાષા","सहायता की भाषा"][language]}
    <select value={language} className="rounded border border-blue-100 bg-white px-2 py-1" onChange={event=>select(Number(event.target.value))}>
      <option value={0}>English</option><option value={1}>ગુજરાતી</option><option value={2}>हिन्दी</option>
    </select>
  </label>;
}
export function AdminArrowNavigationHelp() {
  const { language } = useContext(LanguageContext);
  return <ArrowNavigationHelp language={(["en", "gu", "hi"] as const)[language]}/>;
}

export function AdminHelp({ topic }: { topic:keyof typeof topics }) {
  const { language } = useContext(LanguageContext);
  const [titles,copy] = topics[topic];
  return <ContextualHelp titles={titles} copy={copy} language={language}/>;
}
