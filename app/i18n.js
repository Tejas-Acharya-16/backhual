// Spoken read-backs. Hindi and Kannada lines were written for this prototype and still need
// review by a native speaker before any field use.
const rs = (x) => Math.round(x);

export const SAY = {
  en: {
    shared: (v) => `${v.name}. ${v.kg} kilo, from ${v.from} to ${v.to}. Hiring alone costs ${rs(v.solo)} rupees. On this trip you pay at most ${rs(v.quote)} rupees. Please confirm.`,
    flat: (v) => `${v.name}. ${v.kg} kilo, from ${v.from} to ${v.to}. You pay a fixed ${rs(v.quote)} rupees, the extra cost of your stop. Hiring alone costs ${rs(v.solo)} rupees. Please confirm.`,
    reject: (v) => `${v.name}. Sorry, this load cannot go on this trip. We will offer the next trip.`,
    receipt: (v) => `${v.name}. Solo fare ${rs(v.solo)} rupees. Promised at most ${rs(v.quote)} rupees. You pay ${rs(v.pays)} rupees.${v.topUp > 0.5 ? ` The reserve paid ${rs(v.topUp)} rupees for you.` : ''}`,
  },
  hi: {
    shared: (v) => `${v.name} जी, ${v.kg} किलो, ${v.from} से ${v.to} तक। अकेले गाड़ी करने पर ${rs(v.solo)} रुपये लगते। इस गाड़ी में आप ज़्यादा से ज़्यादा ${rs(v.quote)} रुपये देंगे। कृपया पुष्टि करें।`,
    flat: (v) => `${v.name} जी, ${v.kg} किलो, ${v.from} से ${v.to} तक। आपका किराया तय ${rs(v.quote)} रुपये है। अकेले गाड़ी करने पर ${rs(v.solo)} रुपये लगते। कृपया पुष्टि करें।`,
    reject: (v) => `${v.name} जी, माफ़ कीजिए, यह सामान इस गाड़ी में नहीं जा सकता। अगली गाड़ी में भेजेंगे।`,
    receipt: (v) => `${v.name} जी, अकेले का किराया ${rs(v.solo)} रुपये। वादा था ज़्यादा से ज़्यादा ${rs(v.quote)} रुपये। आप ${rs(v.pays)} रुपये देंगे।${v.topUp > 0.5 ? ` बाकी ${rs(v.topUp)} रुपये रिज़र्व से दिए गए।` : ''}`,
  },
  kn: {
    shared: (v) => `${v.name} ಅವರೇ, ${v.kg} ಕಿಲೋ, ${v.from} ಇಂದ ${v.to} ವರೆಗೆ. ಒಬ್ಬರೇ ಗಾಡಿ ಮಾಡಿದರೆ ${rs(v.solo)} ರೂಪಾಯಿ ಆಗುತ್ತದೆ. ಈ ಗಾಡಿಯಲ್ಲಿ ನೀವು ಹೆಚ್ಚೆಂದರೆ ${rs(v.quote)} ರೂಪಾಯಿ ಕೊಡುತ್ತೀರಿ. ದಯವಿಟ್ಟು ಖಚಿತಪಡಿಸಿ.`,
    flat: (v) => `${v.name} ಅವರೇ, ${v.kg} ಕಿಲೋ, ${v.from} ಇಂದ ${v.to} ವರೆಗೆ. ನಿಮ್ಮ ಬಾಡಿಗೆ ನಿಗದಿತ ${rs(v.quote)} ರೂಪಾಯಿ. ಒಬ್ಬರೇ ಗಾಡಿ ಮಾಡಿದರೆ ${rs(v.solo)} ರೂಪಾಯಿ ಆಗುತ್ತದೆ. ದಯವಿಟ್ಟು ಖಚಿತಪಡಿಸಿ.`,
    reject: (v) => `${v.name} ಅವರೇ, ಕ್ಷಮಿಸಿ, ಈ ಸರಕು ಈ ಗಾಡಿಯಲ್ಲಿ ಹೋಗಲು ಆಗುವುದಿಲ್ಲ. ಮುಂದಿನ ಗಾಡಿಯಲ್ಲಿ ಕಳಿಸುತ್ತೇವೆ.`,
    receipt: (v) => `${v.name} ಅವರೇ, ಒಬ್ಬರೇ ಗಾಡಿ ಬಾಡಿಗೆ ${rs(v.solo)} ರೂಪಾಯಿ. ಭರವಸೆ ಹೆಚ್ಚೆಂದರೆ ${rs(v.quote)} ರೂಪಾಯಿ. ನೀವು ${rs(v.pays)} ರೂಪಾಯಿ ಕೊಡಬೇಕು.${v.topUp > 0.5 ? ` ಉಳಿದ ${rs(v.topUp)} ರೂಪಾಯಿ ಮೀಸಲು ನಿಧಿಯಿಂದ ಕೊಡಲಾಗಿದೆ.` : ''}`,
  },
};
