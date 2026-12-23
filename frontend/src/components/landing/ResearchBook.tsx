import styles from "./ResearchBook.module.css";

const stars = [[157,183],[218,113],[275,169],[333,72],[390,141],[467,94],[510,186],[389,223],[310,269],[215,220]];

export function ResearchBook() {
  return (
    <svg aria-hidden="true" viewBox="0 0 640 540" className={styles.book}>
      <defs>
        <linearGradient id="paper" x2="0.2" y2="1">
          <stop stopColor="#b4faff" stopOpacity=".85" />
          <stop offset=".34" stopColor="#499aff" stopOpacity=".4" />
          <stop offset="1" stopColor="#2443ff" stopOpacity=".16" />
        </linearGradient>
        <radialGradient id="light">
          <stop stopColor="#73eaff" />
          <stop offset=".24" stopColor="#307bff" stopOpacity=".7" />
          <stop offset="1" stopColor="#143eff" stopOpacity="0" />
        </radialGradient>
        <pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1" fill="#bcfaff" />
        </pattern>
        <path id="sheet" d="M320 456 Q210 357 24 363 L108 247 Q241 234 320 340Z" />
      </defs>
      <ellipse cx="320" cy="344" rx="320" ry="195" fill="url(#light)" opacity=".6" />
      <g className={styles.sky}>
        <path d="M157 183 218 113 275 169 333 72 390 141 467 94 510 186 389 223 310 269 215 220 157 183 M218 113 215 220 275 169 390 141 389 223 275 169 310 269 320 340 389 223 467 94" stroke="#4374dc" strokeOpacity=".42" fill="none" />
        {stars.map(([x,y],i) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <circle r={i%3 ? 19 : 33} fill="url(#light)" />
            <circle r={i%3 ? 3 : 5} fill="white" />
          </g>
        ))}
        {Array.from({length: 115}, (_,i) => (
          <circle key={i} cx={65+(i*149)%510} cy={45+(i*i*37)%275} r={i%4*.45+.4} fill="#b6f4ff" opacity={.25+i%6*.12} />
        ))}
      </g>
      {[1,-1].map(side => (
        <g key={side} transform={side === 1 ? undefined : "translate(640 0) scale(-1 1)"}>
          <path d="M320 468 Q190 411 8 424 L104 290 320 345Z" fill="#1239a8" stroke="#729aff" strokeWidth="3" />
          {Array.from({length: 18}, (_,i) => (
            <path key={i} d={`M320 ${465-i*.55} Q190 ${400-i*3} ${17+i*.5} ${416-i*3} L108 ${284-i*2} Q238 250 320 340Z`}
              fill="#183ece" fillOpacity=".19" stroke="#93daff" strokeOpacity=".68" />
          ))}
          <use href="#sheet" fill="url(#paper)" stroke="#d7ffff" strokeWidth="2" />
          <use href="#sheet" fill="url(#dots)" opacity=".66" />
          <g className={styles.page}>
            <path d="M320 456 Q246 318 75 305 L145 193 Q266 224 320 340Z" fill="url(#paper)" stroke="#95deff" />
            <path d="M320 456 Q246 318 75 305 L145 193 Q266 224 320 340Z" fill="url(#dots)" opacity=".6" />
          </g>
        </g>
      ))}
      <ellipse cx="320" cy="384" rx="50" ry="128" fill="url(#light)" />
      <path d="M320 340V456" stroke="white" strokeWidth="2" />
    </svg>
  );
}
