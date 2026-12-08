"use client";

import { useEffect, useRef } from "react";
import { CONFIG, KIT } from "./config";
import { initMaiaCoelhoField } from "./engine";

export function MaiaCoelhoExperience() {
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    let handle: { destroy: () => void } | null = null;
    const timer = window.setTimeout(() => {
      handle = initMaiaCoelhoField(el, CONFIG, KIT);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      handle?.destroy();
    };
  }, []);

  return (
    <div id="page" ref={pageRef} className="page">
      {/* The WebGL field mounts here. */}
      <div className="stage" data-stage="" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />
      <div className="cross" aria-hidden="true" />
      {/* Keyboard aim: what Enter would open (the tile under the crosshair). */}
      <div className="aim" data-aim="" aria-hidden="true" />

      <header className="hud hud--top">
        <button
          className="mark"
          type="button"
          data-fly="hero"
          data-logo=""
          data-t-aria="hud.markLabel"
          aria-label="MaiaCoelho, back to start"
        >
          <span className="mark__word">
            <span
              className="logo-svg"
              role="img"
              aria-label="MaiaCoelho"
              style={{ aspectRatio: "746 / 112" }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -4 746 112">
                <title>MaiaCoelho</title>
                <g
                  fill="none"
                  strokeWidth="14"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke="currentColor"
                >
                  <path d="M0 100 V60 A20 20 0 0 1 40 60 V100 M40 60 A20 20 0 0 1 80 60 V100" />
                  <circle cx="138" cy="70" r="30" />
                  <path d="M168 40 V100" />
                  <path d="M200 40 V100" />
                  <circle cx="258" cy="70" r="30" />
                  <path d="M288 40 V100" />
                  <path d="M369 50.7 A30 30 0 1 0 369 89.3" />
                  <circle cx="428" cy="70" r="30" />
                  <path d="M482 70 H542 A30 30 0 1 0 535 89.3" />
                  <path d="M602 60 A20 20 0 0 1 642 60 V100" />
                  <circle cx="700" cy="70" r="30" />
                  <path d="M570 4 V100" data-role="accent" stroke="#ff4f1a" />
                  <path
                    d="M602 100 V26 C602 12 609 4 619 7"
                    data-role="accent"
                    stroke="#ff4f1a"
                  />
                </g>
                <circle
                  cx="200"
                  cy="14"
                  r="7.5"
                  data-role="accent"
                  fill="#ff4f1a"
                />
              </svg>
            </span>
          </span>
          <span className="mark__symbol" aria-hidden="true">
            <span className="logo-svg" style={{ aspectRatio: "88 / 88" }}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="10 5 88 88">
                <title>MaiaCoelho</title>
                <g
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="18"
                  strokeLinecap="round"
                >
                  <path d="M30 76 V24" />
                  <path d="M58 76 V44 C58 30 66 21 79 25" />
                </g>
              </svg>
            </span>
          </span>
        </button>
        <div className="hud__right">
          <nav className="hud__nav" data-t-aria="hud.flyTo" aria-label="Fly to">
            <button type="button" data-fly="services" data-t="hud.services">
              Services
            </button>
            <button type="button" data-fly="work">
              <span data-t="hud.work">Work</span>{" "}
              <span className="hud__count" data-work-count="">
                01/05
              </span>
            </button>
            <button type="button" data-fly="contact" data-t="hud.contact">
              Contact
            </button>
          </nav>
          <button
            className="pill sound"
            type="button"
            data-sound=""
            aria-pressed="false"
            data-t-aria="hud.sound"
            aria-label="Sound"
          >
            <span className="eq" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="sound__txt" aria-hidden="true" data-t="hud.sound">
              Sound
            </span>
          </button>
        </div>
      </header>

      <footer className="hud hud--bottom">
        <p className="hint">
          <span className="hint__pad" aria-hidden="true">
            <span />
          </span>
          <span data-hint="">Drag · arrows · ↵ open</span>
        </p>
        <p className="coords" aria-hidden="true">
          <span data-t="hud.clock">BRT</span>
          <b className="coords__clock" data-clock="">
            00:00:00
          </b>
          <span className="coords__xy">
            <span>·</span>
            <span>X</span>
            <b data-x="">+0000</b>
            <span>Y</span>
            <b data-y="">+0000</b>
          </span>
        </p>
      </footer>

      <div className="cursor-label" data-label="" aria-hidden="true" />

      <aside className="sheet" data-sheet="" aria-hidden="true">
        <div className="sheet__backdrop" data-close="" />
        <div
          className="sheet__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheet-title"
        >
          <button className="sheet__close" type="button" data-close="">
            <span data-t="sheet.close">Close</span>{" "}
            <span aria-hidden="true">×</span>
          </button>
          <div className="sheet__body" data-sheet-body="" />
        </div>
      </aside>

      <main className="index" data-index="">
        <h1>
          <i>Maia</i>Coelho
        </h1>
        <p>Websites, made with real care. MaiaCoelho design &amp; motion studio.</p>
        <section>
          <h2>Services</h2>
          <h3>Design</h3>
          <p>Social media · Brand · Motion</p>
          <h3>Build</h3>
          <p>Websites · Landing pages · Digital experiences</p>
          <h3>Care</h3>
          <p>Hosting · Maintenance · Upgrades</p>
          <h3>Transform</h3>
          <p>Redesigns · Migrations · Rebuilds</p>
        </section>
        <section>
          <h2>Work</h2>
          <h3>
            <a
              href="https://maiacoelho.design/riverhawks"
              target="_blank"
              rel="noopener noreferrer"
            >
              River Hawks
            </a>
          </h3>
          <p>
            A concept redesign for a college and its athletics department, the Umpqua River Hawks. We modernized the layout and improved the information hierarchy, making the site more fluid—both in terms of navigation and the presentation of information. Website Redesign. 2026.
          </p>
          <h3>
            <a
              href="https://maiacoelho.design/awaken"
              target="_blank"
              rel="noopener noreferrer"
            >
              Awaken Bakery
            </a>
          </h3>
          <p>
            A redesign project, making the 100% gluten-free bakery more modern
            and welcoming. Website Redesign. 2026.
          </p>
          <h3>
            <a
              href="https://maiacoelho.design/ironphysique"
              target="_blank"
              rel="noopener noreferrer"
            >
              Iron Physique
            </a>
          </h3>
          <p>
            A redesign project for an authentic, &ldquo;old-school&rdquo; gym,
            conveying the strong culture they embody. Website Redesign. 2026.
          </p>
          <h3>
            <a
              href="https://maiacoelho.design/frogtape"
              target="_blank"
              rel="noopener noreferrer"
            >
              FrogTape
            </a>
          </h3>
          <p>
            A conceptual, fun, and cheerful project that interactively
            demonstrates the power of FrogTape. Interactive Website. 2026.
          </p>
          <h3>VivaHype</h3>
          <p>
            Presentation of the new Hype beverage line in motion. Motion Design.
            2026.
          </p>
        </section>
        <section>
          <h2>Contact</h2>
          <p>
            <a href="mailto:hello@maiacoelho.design">hello@maiacoelho.design</a>
          </p>
        </section>
        <footer>
          <p>MaiaCoelho — Design, motion and web engineering.</p>
        </footer>
      </main>
    </div>
  );
}
