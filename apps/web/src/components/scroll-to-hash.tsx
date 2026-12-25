"use client";

import { useEffect } from "react";

/** Scrolls to the section in the address (`#…`): the article arrives after the page and the browser no longer finds it by itself. */
export function ScrollToHash() {
  // With braces: in new browsers `scrollIntoView` returns a promise, and React would take what is returned for the effect's cleanup.
  useEffect(() => {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return null;
}
