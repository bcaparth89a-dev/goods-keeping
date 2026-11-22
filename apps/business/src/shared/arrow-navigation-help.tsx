"use client";

import { ContextualHelp } from "./contextual-help";

export function ArrowNavigationHelp({ language }: { language: "en" | "gu" | "hi" }) {
  return <ContextualHelp language={["en", "gu", "hi"].indexOf(language)}
    titles={["Arrow-key navigation", "તીર કીથી નેવિગેશન", "तीर कुंजियों से नेविगेशन"]}
    copy={[
      "Use ← → to move across a row and ↑ ↓ to move between rows. In text fields, move the caret to the edge first. Suggestions use ↑ ↓, Enter and Escape. Press F2 to use a number, date or dropdown field’s own arrow keys, and Escape to return to navigation. In reports, Tab into the table and press Enter to focus a cell’s action.",
      "પંક્તિમાં આગળ-પાછળ જવા ← → અને પંક્તિ બદલવા ↑ ↓ દબાવો. લખાણમાં પહેલાં કર્સરને છેડે લઈ જાઓ. સૂચનો માટે ↑ ↓, Enter અને Escape વાપરો. સંખ્યા, તારીખ કે ડ્રોપડાઉનની પોતાની તીર કી વાપરવા F2 અને નેવિગેશન પર પાછા આવવા Escape દબાવો. અહેવાલમાં Tab વડે કોષ્ટકમાં જાઓ અને કોષની ક્રિયા પર ફોકસ કરવા Enter દબાવો.",
      "पंक्ति में आगे-पीछे जाने के लिए ← → और पंक्तियों के बीच जाने के लिए ↑ ↓ दबाएँ। टेक्स्ट में पहले कर्सर को किनारे तक ले जाएँ। सुझावों के लिए ↑ ↓, Enter और Escape का उपयोग करें। संख्या, तारीख या ड्रॉपडाउन की अपनी तीर कुंजियों के लिए F2 और नेविगेशन पर लौटने के लिए Escape दबाएँ। रिपोर्ट की तालिका में Tab से जाएँ और सेल की कार्रवाई पर फ़ोकस करने के लिए Enter दबाएँ।"
    ]}/>;
}
