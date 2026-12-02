/** Plain module (no "use client"), so the server layout can inline the script. */

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "aba.theme";

/** Runs in <head> before first paint (see app/layout.tsx); light unless dark was saved. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
