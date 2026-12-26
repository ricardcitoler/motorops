/** Tones of the error page drawings, taken from the tokens of the light and dark themes. */
export const CSS = `
.mech{--anatomy-paper:var(--card);--anatomy-top:var(--card);
--anatomy-shade-0:color-mix(in oklab,var(--foreground) 24%,var(--card));--anatomy-shade-1:color-mix(in oklab,var(--foreground) 17%,var(--card));
--anatomy-shade-2:color-mix(in oklab,var(--foreground) 11%,var(--card));--anatomy-shade-3:color-mix(in oklab,var(--foreground) 6%,var(--card));
--mech-hi:color-mix(in oklab,var(--foreground) 82%,var(--card));--mech-mid:color-mix(in oklab,var(--foreground) 52%,var(--card));
--mech-lo:color-mix(in oklab,var(--foreground) 32%,var(--card));--mech-faint:color-mix(in oklab,var(--foreground) 17%,var(--card));
--mech-halo:.16;--part:var(--info);display:block;width:100%;height:auto;overflow:visible}
.dark .mech{--anatomy-top:color-mix(in oklab,var(--foreground) 15%,var(--card));--anatomy-shade-0:color-mix(in oklab,#000 45%,var(--card));
--anatomy-shade-1:var(--card);--anatomy-shade-2:color-mix(in oklab,var(--foreground) 4%,var(--card));
--anatomy-shade-3:color-mix(in oklab,var(--foreground) 9%,var(--card));--mech-halo:.8}
.mech path{vector-effect:non-scaling-stroke}
.mech .iso-fill{fill:var(--anatomy-paper)}
.mech .iso-shade[data-shade="0"],.mech .mech-hole{fill:var(--anatomy-shade-0)}
.mech .iso-shade[data-shade="1"]{fill:var(--anatomy-shade-1)}
.mech .iso-shade[data-shade="2"]{fill:var(--anatomy-shade-2)}
.mech .iso-shade[data-shade="3"]{fill:var(--anatomy-shade-3)}
.mech .iso-top{fill:var(--anatomy-top)}
.mech .iso-line{fill:none;stroke:var(--mech-lo);stroke-width:.8px;stroke-linecap:round;stroke-linejoin:round}
.mech .iso-line[data-tone="hi"]{stroke:var(--mech-hi);stroke-width:1px}
.mech .iso-line[data-tone="mid"]{stroke:var(--mech-mid)}
.mech .iso-line[data-tone="faint"]{stroke:var(--mech-faint)}
.mech .iso-dots circle,.mech .mech-dot{fill:var(--mech-mid)}
.mech .iso-halo{fill:#000;filter:blur(10px);opacity:var(--mech-halo);transform:translateY(6px)}
.mech .mech-face{stroke:var(--mech-hi);stroke-width:1px;stroke-linejoin:round}
.mech .mech-web{fill:var(--anatomy-shade-3);stroke:var(--mech-lo);stroke-width:.8px}
.mech .mech-hole{stroke:var(--mech-mid);stroke-width:.8px}
.mech .mech-socket{fill:var(--anatomy-shade-2)}
.mech .mech-dot,.mech .mech-mark{fill:none;stroke:var(--mech-mid);stroke-width:2.4px;stroke-linecap:round}
.mech .mech-mark{stroke:var(--mech-hi);stroke-width:4px}
.mech .mech-hose,.mech .mech-hose-in{vector-effect:none;fill:none;stroke-linecap:butt;stroke:var(--mech-mid);stroke-width:7}
.mech .mech-hose-in{stroke:var(--anatomy-shade-2);stroke-width:5}
.mech .rubber{--anatomy-top:color-mix(in oklab,var(--foreground) 58%,var(--card));--anatomy-shade-0:color-mix(in oklab,var(--foreground) 88%,var(--card));
--anatomy-shade-1:color-mix(in oklab,var(--foreground) 80%,var(--card));--anatomy-shade-2:color-mix(in oklab,var(--foreground) 72%,var(--card));--anatomy-shade-3:color-mix(in oklab,var(--foreground) 66%,var(--card))}
.dark .mech .rubber{--anatomy-top:color-mix(in oklab,#000 30%,var(--card));--anatomy-shade-0:#000;--anatomy-shade-1:color-mix(in oklab,#000 80%,var(--card));--anatomy-shade-2:color-mix(in oklab,#000 70%,var(--card));--anatomy-shade-3:color-mix(in oklab,#000 55%,var(--card))}
.mech .rubber .iso-line[data-tone="lo"]{stroke:color-mix(in oklab,var(--mech-hi) 55%,var(--card))}
.mech .mech-code{fill:none;stroke:var(--mech-hi);stroke-width:3px;stroke-linecap:round;stroke-linejoin:round}
.mech .mech-needle{stroke:var(--mech-hi);stroke-width:2.2px}
.mech[data-kind="jammed"]{--part:var(--destructive)}
.mech[data-kind="unplugged"]{--part:var(--signal)}
.mech .part .iso-top{fill:color-mix(in oklab,var(--part) 20%,var(--card))}
.mech .part .mech-web{fill:color-mix(in oklab,var(--part) 32%,var(--card))}
.mech .part .iso-shade[data-shade="0"],.mech .part .mech-hole{fill:color-mix(in oklab,var(--part) 78%,#000)}
.mech .part .iso-shade[data-shade="1"]{fill:color-mix(in oklab,var(--part) 86%,var(--card))}
.mech .part .iso-shade[data-shade="2"]{fill:color-mix(in oklab,var(--part) 68%,var(--card))}
.mech .part .iso-shade[data-shade="3"]{fill:color-mix(in oklab,var(--part) 50%,var(--card))}
.mech .part :is(.iso-line,.mech-face,.mech-hole,.mech-web){stroke:color-mix(in oklab,var(--part) 80%,var(--foreground))}
.mech .part .iso-line[data-tone="faint"]{stroke:color-mix(in oklab,var(--part) 55%,var(--card))}
.mech [data-lamp]{--part:var(--mech-mid)}
.mech [data-lamp="fault"]{--part:var(--destructive)}
.mech [data-lamp="wait"]{--part:var(--signal)}
.mech [data-lamp] .iso-top{fill:color-mix(in oklab,var(--part) 75%,var(--card))}
.mech [data-lamp] .iso-shade{fill:var(--part)}
`;
