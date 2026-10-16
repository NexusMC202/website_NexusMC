/** Active Obsidian scene shares the existing motion controller, with distinct geometry. */
export function ObsidianScene(){return <>
 <div className="nx-obsidian-light"/>
 <div className="nx-background-depth nx-background-far"><svg className="nx-obsidian-scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" focusable="false"><defs>
 <linearGradient id="nx-metal" x1="0" y1="0" x2="1" y2=".6"><stop stopColor="#0c1016"/><stop offset=".19" stopColor="#33414d"/><stop offset=".38" stopColor="#7a8c9b"/><stop offset=".44" stopColor="#24313e"/><stop offset=".66" stopColor="#111a23"/><stop offset=".86" stopColor="#536978"/><stop offset="1" stopColor="#171d25"/></linearGradient>
 <linearGradient id="nx-metal-edge"><stop stopColor="#8498a6" stopOpacity=".2"/><stop offset=".55" stopColor="#d8e3ec" stopOpacity=".65"/><stop offset="1" stopColor="#52616e" stopOpacity=".15"/></linearGradient>
 </defs><g className="nx-ribbon nx-metal-sweep"><path fill="#080c10" opacity=".4" transform="translate(12 18)" d="M-170-160C160-60 320 126 214 322C100 531-148 565 67 888L-80 1110C-384 647-155 497 74 276C180 174-14 93-220 62Z"/><path fill="url(#nx-metal)" stroke="url(#nx-metal-edge)" strokeWidth="2" d="M-170-160C160-60 320 126 214 322C100 531-148 565 67 888L-80 1110C-384 647-155 497 74 276C180 174-14 93-220 62Z"/></g>
 <g className="nx-ribbon nx-metal-loop"><path fill="url(#nx-metal)" stroke="url(#nx-metal-edge)" strokeWidth="2" d="M1720 130C1350 225 1310 451 1442 581C1562 699 1510 801 1290 856C1140 894 1060 1007 1030 1160L1160 1220C1205 1090 1270 1035 1460 1000C1800 938 1820 687 1630 529C1490 412 1640 360 1790 319Z"/></g></svg></div>
 <div className="nx-background-depth nx-background-near"><div className="nx-metal-shell"/></div>
 </>}
