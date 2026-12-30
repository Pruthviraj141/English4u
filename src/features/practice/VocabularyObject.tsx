import type { ObjectKind } from '../../lib/scene-catalog'

// Each silhouette shares the same small viewbox and contour weight.
export function VocabularyObject({ kind }: { kind: ObjectKind }) {
  return <svg width="80" height="72" viewBox="0 0 80 72" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {kind === 'train' ? <g className="object-train"><rect x="12" y="14" width="55" height="39" rx="10" fill="#9edbd4"/><path d="M12 38h55M24 19v13m16-13v13m15-13v13M8 63h64"/><circle cx="24" cy="55" r="6" fill="#f6cf79"/><circle cx="55" cy="55" r="6" fill="#f6cf79"/></g>
    : kind === 'plane' ? <g className="object-plane"><path d="m8 32 62-20-22 48-13-19-14 12-1-17z" fill="#b5e6f4"/><path d="m20 36 50-24-35 29"/></g>
    : kind === 'cat' ? <g className="object-cat"><path d="M21 29 22 8l17 13 19-13 2 23c12 19 0 31-20 31S9 48 21 29Z" fill="#ffc28e"/><path d="m30 36 2 1m17 0 2-1m-17 9 6 3 5-3m-5 3v5M18 44l-9-2m10 10-9 2m51-10 10-2m-10 10 10 2"/></g>
    : kind === 'dog' ? <g className="object-dog">
      <path className="object-tail" d="M57 56q19-3 12-18" stroke="#cf8e64" strokeWidth="7"/>
      <path d="M26 49h28v14H26Z" fill="#efbb7e"/>
      <g className="dog-head">
        <path className="dog-ear" d="M23 24Q7 12 11 42l12 6" fill="#ce986f"/>
        <path d="M57 24q15-9 12 18l-12 6" fill="#ce986f"/>
        <rect x="21" y="18" width="39" height="42" rx="17" fill="#f6c68c"/>
        <ellipse cx="41" cy="47" rx="13" ry="10" fill="#ffe9c7" stroke="none"/>
        <path className="dog-eyes" d="M31 34v3m18-3v3"/>
        <path className="dog-happy" d="M28 36q3-5 6 0m12 0q3-5 6 0"/>
        <path d="m37 43 4 3 4-3Z" fill="currentColor"/>
        <path className="dog-smile" d="M41 46v5m-7-1q7 8 14 0"/>
        <path className="dog-tongue" d="M38 54v3q3 5 6 0v-3" fill="#ec9696"/>
        <path className="dog-brow" d="m27 28 8-2"/>
      </g>
      <path d="M27 62h10m9 0h10"/>
    </g>
    : kind === 'bird' ? <g className="object-bird"><path d="M16 43c-7-26 34-31 39-9l14 3-12 9c-9 23-35 15-41-3Z" fill="#a3cbe7"/><path d="M30 39q-14-18-21-7 8 15 22 19" fill="#e4d8f5" className="object-wing"/><circle cx="48" cy="32" r="2" fill="currentColor"/><path d="m34 59-3 6m11-6 3 6"/></g>
    : kind === 'clock' ? <><circle cx="40" cy="35" r="25" fill="#ffdf95"/><circle cx="40" cy="35" r="20" fill="#fff8df"/><path className="object-clock-hand" d="M40 19v16l12 6"/><path d="m23 59-4 7m38-7 4 7"/></>
    : kind === 'book' ? <g className="object-book"><path d="M9 20q16-9 31 0 15-9 31 0v39q-17-6-31 1-15-7-31-1Z" fill="#fdf3db"/><path d="M40 20v40M18 30h13m-13 9h13m18-9h13m-13 9h13"/></g>
    : kind === 'cup' ? <><path d="M56 27q25-4 12 18l-12 2" fill="#efa888"/><path d="M17 23h41v27q-1 13-20 13T17 50Z" fill="#ffd1a2"/><path className="object-steam" d="M28 17q-7-7 0-13m16 13q-7-7 0-13"/><path d="M24 31v13" stroke="white" strokeWidth="4"/></>
    : kind === 'phone' ? <><rect x="21" y="7" width="38" height="58" rx="8" fill="#b8b5e7"/><rect x="27" y="17" width="26" height="34" rx="3" fill="#f5f3ff"/><path d="M36 11h8m-6 47h4M32 26h15m-15 8h10"/></>
    : kind === 'house' ? <><path d="m8 32 32-25 32 25" fill="#efa58c"/><path d="M17 30v33h46V30" fill="#ffdfac"/><path d="M34 63V42h15v21M24 34h7v8h-7Z"/></>
    : kind === 'tree' ? <><path d="M39 35v29m0-14L25 40m14 4 14-12" stroke="#b38866" strokeWidth="7"/><path d="M18 42C-2 26 24 8 35 18 44-4 75 18 59 32 79 47 47 60 39 45c-6 12-28 10-21-3Z" fill="#abd992"/><path d="m30 35 8 6 13-13"/></>
    : kind === 'letter' ? <><rect x="8" y="18" width="64" height="42" rx="7" fill="#c9ddeb"/><path d="m9 22 31 22 31-22M10 58l20-20m40 20L50 38"/><path d="M29 8h22" stroke="#e4ac6b"/></>
    : kind === 'bag' ? <><path d="M25 24V17a15 15 0 0 1 30 0v7"/><path d="M15 24h50l5 40H10Z" fill="#edbb88"/><path d="M25 29v8m30-8v8"/></>
    : kind === 'ball' ? <g className="object-ball"><circle cx="40" cy="37" r="27" fill="#fff1c9"/><path d="m40 25 12 9-5 14H33l-5-14Zm0 0V10m12 24 14-7m-19 21 9 13m-23-13-9 13m4-27-14-7"/></g>
    : kind === 'checklist' ? <><rect x="17" y="13" width="46" height="52" rx="7" fill="#e4d3f4"/><rect x="28" y="7" width="24" height="14" rx="4" fill="#fcddb1"/><path className="object-check" d="m24 34 4 4 6-8m-10 20 4 4 6-8" stroke="#28665e"/><path d="M41 34h14m-14 16h14"/></>
    : kind === 'calendar' ? <><rect x="11" y="16" width="58" height="47" rx="7" fill="#ffe5be"/><path d="M11 31h58M24 9v14m32-14v14M23 42h2m13 0h2m13 0h2M23 53h2m13 0h2"/><circle cx="54" cy="53" r="6" fill="#e59696"/></>
    : kind === 'map' ? <><path d="m8 19 20-7 24 8 20-8v42l-20 8-24-8-20 7Z" fill="#c8e1ac"/><path d="M28 12v42m24-34v42"/><path d="M15 46c19-19 33 8 49-19" stroke="#317d79" strokeDasharray="4 5"/><circle cx="65" cy="25" r="4" fill="#ec9696"/></>
    : kind === 'computer' ? <><rect x="14" y="12" width="52" height="37" rx="5" fill="#b4d8e8"/><path d="M7 59 14 49h52l7 10v4H7Z" fill="#ddd0ef"/><path d="m31 23-7 6 7 6m18-12 7 6-7 6m-6-13-6 15M30 56h20"/></>
    : kind === 'umbrella' ? <><path d="M40 13C20 13 10 28 8 39q10-9 21 0 11-9 22 0 11-9 21 0c-2-11-12-26-32-26Z" fill="#b7c6ed"/><path d="M40 7v49q0 14-11 8m11-51q-12 13-11 26m11-26q12 13 11 26"/><path className="object-rain" d="m15 9-2 5m47-8-2 5M9 53l-2 5m59-7-2 5" stroke="#6ca2c5"/></>
    : kind === 'bicycle' ? <g className="object-bicycle"><circle cx="19" cy="48" r="14" fill="#dceec7"/><circle cx="61" cy="48" r="14" fill="#dceec7"/><path d="m19 48 13-27 12 27H19l28-23 14 23m-14-23 4-11h9M27 21h12"/><circle cx="44" cy="48" r="3" fill="#e8aa7a"/></g>
    : kind === 'camera' ? <><path d="m24 22 6-10h20l6 10"/><rect x="8" y="22" width="64" height="39" rx="9" fill="#b1d7d3"/><circle cx="40" cy="41" r="14" fill="#ecf3ec"/><circle cx="40" cy="41" r="8" fill="#afc6e4"/><path className="object-flash" d="M13 12V4m-4 4h8" stroke="#f0ba52"/><path d="M59 29h4"/></>
    : kind === 'music' ? <g className="object-music"><path d="M25 51V20l36-8v30" strokeWidth="5"/><ellipse cx="18" cy="53" rx="10" ry="7" fill="#d7b7e7"/><ellipse cx="54" cy="44" rx="10" ry="7" fill="#a5d9d0"/><path d="M25 29l36-8"/></g>
    : kind === 'bus' ? <g className="object-bus"><rect x="7" y="17" width="65" height="38" rx="9" fill="#ffc978"/><path d="M16 24h29v15H16Zm38 0h11v27H54M30 24v15"/><circle cx="22" cy="56" r="7" fill="#bbcef0"/><circle cx="58" cy="56" r="7" fill="#bbcef0"/><path d="M10 44h9m44 0h7"/></g>
    : kind === 'shirt' ? <g className="object-shirt"><path d="m25 12-19 14 11 16 9-5-3 28h34l-3-28 9 5 11-16-19-14-15 7Z" fill="#cebbef"/><path d="M25 12q15 22 30 0M31 47h18"/></g>
    : kind === 'sun' ? <g className="object-sun"><path d="M40 3v7m0 50v8M7 35h7m52 0h7M15 10l6 6m38 39 6 6M65 10l-6 6M21 55l-6 6" stroke="#dca043" strokeWidth="4"/><circle cx="40" cy="35" r="22" fill="#ffdc84"/><path d="M31 32v3m18-3v3m-16 8q7 7 14 0"/></g>
    : kind === 'bed' ? <g className="object-bed"><path d="M9 24v40m62-22v22M9 56h62" strokeWidth="5"/><rect x="12" y="29" width="58" height="24" rx="6" fill="#b7d7ec"/><rect x="15" y="24" width="20" height="14" rx="5" fill="#fff1d2"/><path d="M39 30v23m10-16h12" stroke="#789cac"/><path className="object-sleep" d="M50 12h10l-10 9h10"/></g>
    : kind === 'family' ? <g className="object-family"><circle cx="24" cy="21" r="12" fill="#f5c58d"/><circle cx="56" cy="21" r="12" fill="#c7b5e8"/><path d="M7 60V47q0-15 17-15t17 15v13M39 60V47q0-15 17-15t17 15v13" fill="#c2dfcb"/><circle cx="40" cy="43" r="9" fill="#ffd68d"/><path d="M26 66v-7q0-10 14-10t14 10v7" fill="#a4d5e8"/><path d="M21 21h1m32 0h1m-17 22h4"/></g>
    : kind === 'window' ? <g className="object-window"><path d="M10 12h60v48H10Z" fill="#bce5f2"/><path d="M40 12v48M10 36h60M6 64h68M19 7h42" /><path d="m23 48 10-8 8 6 13-13" stroke="#68a59b"/><path className="window-shine" d="M17 20h12m18 0h13" stroke="#fff" strokeWidth="4"/></g>
    : kind === 'chair' ? <g className="object-chair"><path d="M22 12h37v27H22ZM20 42h43q7 0 7 7v7H13v-7q0-7 7-7Z" fill="#d5b8a1"/><path d="M20 56v10m40-10v10M22 22h37m-28 17v4m20-4v4" /></g>
    : kind === 'plate' ? <g className="object-plate"><ellipse cx="40" cy="39" rx="31" ry="25" fill="#fff0d5"/><ellipse cx="40" cy="39" rx="23" ry="17" fill="#f0bd8a"/><path d="M23 37q8-15 16 0 9-10 15 4" fill="#a9d69f" stroke="none"/><circle cx="51" cy="31" r="6" fill="#f5d27e"/><path d="M8 16v23m-3-23v11m6-11v11m61-12v44"/></g>
    : kind === 'table' ? <g className="object-table"><ellipse cx="40" cy="24" rx="33" ry="12" fill="#efd6b1"/><path d="M13 29l5 34h6l3-30m26-1 3 31h6l5-34" fill="#b98f76"/></g>
    : kind === 'parcel' ? <g className="object-parcel"><path d="m12 27 28-15 28 15v31L40 67 12 55Z" fill="#eac494"/><path d="M12 27l28 15 28-15M40 42v25M27 19l29 16v15l9-4V31" fill="#f6dfbe"/><path d="M20 45l10 5m-10 4 10 5"/></g>
    : kind === 'car' ? <g className="object-car"><path d="M8 46l4-12 11-4 7-15h25l9 16 9 7v13H8Z" fill="#a9d2e9"/><path d="m31 18-5 13h34l-7-13Z" fill="#edfaff"/><circle cx="21" cy="53" r="8" fill="#b4a8c9"/><circle cx="61" cy="53" r="8" fill="#b4a8c9"/></g>
    : kind === 'washer' ? <g className="object-washer"><rect x="14" y="8" width="52" height="58" rx="7" fill="#bed9e7"/><circle cx="40" cy="43" r="18" fill="#f0f8fb"/><path className="object-drum" d="M28 45q12-12 24 0t-24 0" fill="#e3bfea"/><path d="M22 17h17m14 0h4"/></g>
    : kind === 'medicine' ? <g className="object-medicine"><rect x="14" y="25" width="36" height="40" rx="7" fill="#e0b9de"/><rect x="12" y="17" width="40" height="12" rx="4" fill="#f4e3f4"/><path d="M22 39h20m-10-10v20M54 33l16 20q5 12-8 12L46 46q-5-11 8-13Z" fill="#f1ca95"/></g>
    : kind === 'water' ? <g className="object-water"><rect x="30" y="8" width="20" height="9" rx="3" fill="#80b7d7"/><path d="M31 17v8q-12 7-12 20v17q21 10 42 0V45q0-13-12-20v-8Z" fill="#ceeef8"/><path d="M22 48q18 9 36 0v12q-18 7-36 0Z" fill="#7ec6e6"/></g>
    : kind === 'cake' ? <g className="object-cake"><rect x="10" y="34" width="60" height="26" rx="6" fill="#eeb1a8"/><path d="M10 39q8 11 15 0t15 0 15 0 15 0" fill="#fff2dd"/><path d="M40 34V18" strokeWidth="5"/><path className="object-flame" d="M40 18q-11-6 0-15 11 9 0 15" fill="#ffd378"/><ellipse cx="40" cy="64" rx="33" ry="3" fill="#d7c4e8"/></g>
    : kind === 'fruit' ? <g className="object-fruit"><path d="M8 39h64l-10 23H18Z" fill="#d9b084"/><path d="M23 39c-17-13 0-25 9-16 10-9 24 5 13 16Z" fill="#ef9b86"/><path d="M32 23q1-10 11-12 0 9-11 12" fill="#a6ce95"/><path d="M45 31q17 8 22-6-1 23-22 14Z" fill="#fbda83"/></g>
    : kind === 'ticket' ? <g className="object-ticket"><path d="M9 20h62v10q-10 5 0 10v12H9V40q10-5 0-10Z" fill="#f7d89d"/><path d="M50 21v30" strokeDasharray="3 4"/><path d="M19 30h20m-20 9h13m25-10h6m-6 10h6"/></g>
    : kind === 'idea' ? <><path d="M28 50c0-12-12-12-12-27 0-27 48-27 48 0 0 15-12 15-12 27Z" fill="#ffda85"/><path d="M29 56h22m-19 7h16M34 50V31l6 5 6-5v19M8 9l-5-5m69 5 5-5"/></>
    : <><path d="M9 14h41q10 0 10 10v14q0 10-10 10H30L16 60l2-12q-9 0-9-10Z" fill="#bee4d9"/><path d="M50 34h15q8 0 8 8v10q0 9-9 9l1 9-12-9H41q-8 0-8-8v-5" fill="#d4bce9"/><path d="M23 28h23m-23 9h14m16 9h9"/></>}
  </svg>
}
