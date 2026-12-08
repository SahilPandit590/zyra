"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import "./homepage.css";

const NAV_ITEMS = [
  { id: "home", label: "Home", href: "#home" },
  { id: "services", label: "Services", href: "#services" },
  { id: "about", label: "About", href: "#about" },
  { id: "contact", label: "Contact", href: "#contact" },
] as const;

export function ZyraHomepage() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("home");

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    }
    function handleResize() {
      if (window.innerWidth >= 960) {
        setMobileOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Scroll-spy active section tracking
  useEffect(() => {
    const sectionIds = ["home", "services", "about", "contact"];
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (!elements.length || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      {
        rootMargin: "-20% 0px -55% 0px",
        threshold: [0.1, 0.25, 0.5],
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Scroll reveal + interactive hero diagram + contact form validation
  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const revealTargets = Array.from(
      document.querySelectorAll<HTMLElement>("[data-reveal]")
    );
    let revealObserver: IntersectionObserver | null = null;

    if (!reduceMotion && "IntersectionObserver" in window && revealTargets.length) {
      revealObserver = new IntersectionObserver(
        (entries, obs) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              obs.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.12 }
      );
      for (const el of revealTargets) {
        revealObserver.observe(el);
      }
    } else {
      for (const el of revealTargets) {
        el.classList.add("is-visible");
      }
    }

    // Hero diagram controller
    const stage = document.getElementById("diagram-stage");
    const hub = document.getElementById("diagram-hub");
    const panelBody = document.getElementById("diagram-panel-body");
    const dot = document.getElementById("diagram-dot") as SVGCircleElement | null;
    const heroDiagram = document.getElementById("hero-diagram");

    const services: Record<
      string,
      { title: string; desc: string; bullets: string[]; href: string }
    > = {
      software: {
        title: "Custom Software",
        desc: "We design and build custom web portals, internal dashboards, and mobile tools tailored to your daily operations and reporting workflows.",
        bullets: [
          "Workflow mapping and technical scoping",
          "Iterative builds with regular staging reviews",
          "Automated testing and source-code handover",
        ],
        href: "#service-software",
      },
      cloud: {
        title: "Cloud Migration",
        desc: "We move file servers, databases, and business applications to managed cloud infrastructure with verified backups and cost controls.",
        bullets: [
          "Infrastructure audit and planning",
          "Phased migration with rollback plan",
          "Staff handover and documentation",
        ],
        href: "#service-cloud",
      },
      network: {
        title: "Network Setup",
        desc: "We plan and configure office networks, remote VPN access, and endpoint security across single or multi-site workplaces.",
        bullets: [
          "Site survey and hardware specification",
          "Router, firewall, and VPN configuration",
          "Access controls and backup routing",
        ],
        href: "#service-consulting",
      },
      support: {
        title: "Support and Maintenance",
        desc: "We keep your websites, servers, and office software secure and dependable through scheduled patching and direct engineering support.",
        bullets: [
          "24/7 uptime and security monitoring",
          "Scheduled patching and backup checks",
          "Direct help desk access for your team",
        ],
        href: "#service-support",
      },
    };

    let activeKey: string | null = null;
    let userInteracted = false;
    let cycleTimer: ReturnType<typeof setInterval> | null = null;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let cycleIndex = 0;

    const nodes = stage ? Array.from(stage.querySelectorAll<HTMLElement>(".diagram-node")) : [];
    const diagramLines = stage ? Array.from(stage.querySelectorAll<SVGLineElement>(".diagram-line")) : [];

    function positionLines() {
      if (!stage || !hub) return;
      const sRect = stage.getBoundingClientRect();
      const hRect = hub.getBoundingClientRect();
      const hx = hRect.left - sRect.left + hRect.width / 2;
      const hy = hRect.top - sRect.top + hRect.height / 2;
      const centers: Record<string, { x: number; y: number }> = {};

      for (const node of nodes) {
        const nRect = node.getBoundingClientRect();
        const key = node.getAttribute("data-service") ?? "";
        const cx = nRect.left - sRect.left + nRect.width / 2;
        const cy = nRect.top - sRect.top + nRect.height / 2;
        if (key) centers[key] = { x: cx, y: cy };
        const line = stage.querySelector<SVGLineElement>(`[data-line="${key}"]`);
        if (line) {
          line.setAttribute("x1", String(cx));
          line.setAttribute("y1", String(cy));
          line.setAttribute("x2", String(hx));
          line.setAttribute("y2", String(hy));
        }
      }

      const dashTop = document.getElementById("dash-top");
      const dashBottom = document.getElementById("dash-bottom");
      if (dashTop && centers.software && centers.cloud) {
        dashTop.setAttribute("x1", String(centers.software.x));
        dashTop.setAttribute("y1", String(centers.software.y));
        dashTop.setAttribute("x2", String(centers.cloud.x));
        dashTop.setAttribute("y2", String(centers.cloud.y));
      }
      if (dashBottom && centers.network && centers.support) {
        dashBottom.setAttribute("x1", String(centers.network.x));
        dashBottom.setAttribute("y1", String(centers.network.y));
        dashBottom.setAttribute("x2", String(centers.support.x));
        dashBottom.setAttribute("y2", String(centers.support.y));
      }
    }

    function animateDot(key: string) {
      if (reduceMotion || !dot || !stage) return;
      const line = stage.querySelector<SVGLineElement>(`[data-line="${key}"]`);
      if (!line) return;
      const x1 = Number.parseFloat(line.getAttribute("x2") ?? "");
      const y1 = Number.parseFloat(line.getAttribute("y2") ?? "");
      const x2 = Number.parseFloat(line.getAttribute("x1") ?? "");
      const y2 = Number.parseFloat(line.getAttribute("y1") ?? "");
      if (Number.isNaN(x1) || Number.isNaN(x2)) return;
      let start: number | null = null;
      function step(ts: number) {
        if (!dot) return;
        if (start === null) start = ts;
        const p = Math.min((ts - start) / 420, 1);
        dot.setAttribute("cx", String(x1 + (x2 - x1) * p));
        dot.setAttribute("cy", String(y1 + (y2 - y1) * p));
        dot.style.opacity = p < 1 ? "1" : "0";
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    function renderPanel(key: string | null) {
      if (!panelBody) return;
      const item = key ? services[key] : null;
      const renderContent = () => {
        if (!panelBody) return;
        panelBody.replaceChildren();
        if (!item) {
          const empty = document.createElement("p");
          empty.className = "diagram-panel-empty";
          empty.textContent = "Select a service to see how we work with it.";
          panelBody.appendChild(empty);
          return;
        }
        const h3 = document.createElement("h3");
        h3.className = "diagram-panel-title";
        h3.textContent = item.title;
        const desc = document.createElement("p");
        desc.className = "diagram-panel-desc";
        desc.textContent = item.desc;
        const ul = document.createElement("ul");
        ul.className = "diagram-panel-list";
        for (const bullet of item.bullets) {
          const li = document.createElement("li");
          li.textContent = bullet;
          ul.appendChild(li);
        }
        const a = document.createElement("a");
        a.className = "diagram-panel-link";
        a.href = item.href;
        a.textContent = "View this service →";
        panelBody.append(h3, desc, ul, a);
      };

      if (fadeTimer) clearTimeout(fadeTimer);
      if (reduceMotion) {
        renderContent();
        return;
      }
      panelBody.classList.add("is-fading");
      fadeTimer = setTimeout(() => {
        renderContent();
        panelBody.classList.remove("is-fading");
      }, 150);
    }

    function stopAutoCycle() {
      userInteracted = true;
      if (cycleTimer) {
        clearInterval(cycleTimer);
        cycleTimer = null;
      }
    }

    function selectService(key: string | null, isUser: boolean) {
      if (isUser) stopAutoCycle();
      if (activeKey === key) return;
      activeKey = key;

      for (const node of nodes) {
        const nKey = node.getAttribute("data-service");
        const isMatch = Boolean(key && nKey === key);
        node.classList.toggle("is-active", isMatch);
        node.setAttribute("aria-pressed", String(isMatch));
      }

      for (const line of diagramLines) {
        const lKey = line.getAttribute("data-line");
        line.classList.toggle("is-active", Boolean(key && lKey === key));
      }

      renderPanel(key);
      if (key) animateDot(key);
    }

    const keys = ["software", "cloud", "network", "support"];
    function startAutoCycle() {
      if (reduceMotion || userInteracted || !stage || !hub || !panelBody) return;
      if (cycleTimer) clearInterval(cycleTimer);
      cycleTimer = setInterval(() => {
        if (document.hidden) return;
        selectService(keys[cycleIndex % keys.length], false);
        cycleIndex += 1;
      }, 4000);
    }

    const cleanups: Array<() => void> = [];
    if (stage && hub && panelBody) {
      for (const node of nodes) {
        const key = node.getAttribute("data-service");
        const onEnter = () => selectService(key, true);
        const onFocus = () => selectService(key, true);
        const onClick = () => selectService(key, true);
        node.addEventListener("mouseenter", onEnter);
        node.addEventListener("focus", onFocus);
        node.addEventListener("click", onClick);
        cleanups.push(() => {
          node.removeEventListener("mouseenter", onEnter);
          node.removeEventListener("focus", onFocus);
          node.removeEventListener("click", onClick);
        });
      }

      const onHubClick = () => selectService(null, true);
      hub.addEventListener("click", onHubClick);
      cleanups.push(() => hub.removeEventListener("click", onHubClick));

      if (heroDiagram) {
        const onDiagramKey = (event: KeyboardEvent) => {
          if (event.key === "Escape") {
            selectService(null, true);
            hub.focus();
          }
        };
        heroDiagram.addEventListener("keydown", onDiagramKey);
        cleanups.push(() => heroDiagram.removeEventListener("keydown", onDiagramKey));
      }

      const onVisibility = () => {
        if (document.hidden && cycleTimer) {
          clearInterval(cycleTimer);
          cycleTimer = null;
        } else if (!document.hidden) {
          startAutoCycle();
        }
      };
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("resize", positionLines);
      cleanups.push(() => {
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("resize", positionLines);
      });

      positionLines();
      startAutoCycle();
    }

    // Contact form validation
    const form = document.getElementById("contact-form") as HTMLFormElement | null;
    const successBox = document.getElementById("form-success");
    const nameInput = document.getElementById("contact-name") as HTMLInputElement | null;
    const emailInput = document.getElementById("contact-email") as HTMLInputElement | null;
    const phoneInput = document.getElementById("contact-phone") as HTMLInputElement | null;
    const messageInput = document.getElementById("contact-message") as HTMLTextAreaElement | null;

    function showError(input: HTMLElement | null, errorId: string, message: string) {
      const el = document.getElementById(errorId);
      if (el) el.textContent = message;
      if (!input) return;
      if (message) {
        input.setAttribute("aria-invalid", "true");
      } else {
        input.removeAttribute("aria-invalid");
      }
    }

    if (form && successBox && nameInput && emailInput && phoneInput && messageInput) {
      const onSubmit = (event: Event) => {
        event.preventDefault();
        successBox.classList.remove("is-visible");
        successBox.textContent = "";

        let firstInvalid: HTMLElement | null = null;

        const nameVal = nameInput.value.trim();
        if (nameVal.length < 2) {
          showError(nameInput, "name-error", "Please enter your full name.");
          firstInvalid = firstInvalid || nameInput;
        } else {
          showError(nameInput, "name-error", "");
        }

        const emailVal = emailInput.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailVal)) {
          showError(emailInput, "email-error", "Please enter a valid work email address.");
          firstInvalid = firstInvalid || emailInput;
        } else {
          showError(emailInput, "email-error", "");
        }

        const phoneVal = phoneInput.value.trim();
        const digits = phoneVal.replace(/\D/g, "");
        if (phoneVal && (!/^[+\d\s().-]+$/.test(phoneVal) || digits.length < 7)) {
          showError(phoneInput, "phone-error", "Please enter a valid phone number or leave this field blank.");
          firstInvalid = firstInvalid || phoneInput;
        } else {
          showError(phoneInput, "phone-error", "");
        }

        const messageVal = messageInput.value.trim();
        if (messageVal.length < 10) {
          showError(messageInput, "message-error", "Please include a brief summary of your request.");
          firstInvalid = firstInvalid || messageInput;
        } else {
          showError(messageInput, "message-error", "");
        }

        if (firstInvalid) {
          firstInvalid.focus();
          return;
        }

        form.reset();
        successBox.textContent = `Thank you, ${nameVal}. Your consultation request has been received and our team will reply within one business day.`;
        successBox.classList.add("is-visible");
        successBox.focus();
      };
      form.addEventListener("submit", onSubmit);
      cleanups.push(() => form.removeEventListener("submit", onSubmit));
    }

    return () => {
      if (revealObserver) revealObserver.disconnect();
      if (cycleTimer) clearInterval(cycleTimer);
      if (fadeTimer) clearTimeout(fadeTimer);
      for (const fn of cleanups) fn();
    };
  }, []);

  return (
    <div className="zyra-marketing">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      {/* Top bar */}
      <div className="top-bar">
        <div className="container top-bar-inner">
          <div className="top-bar-left">
            <a href="tel:+919032742059">+91 90327 42059</a>
            <a href="mailto:sahilpandit590@gmail.com">sahilpandit590@gmail.com</a>
          </div>
          <div>Mon–Fri, 9:00 AM – 5:30 PM IST</div>
        </div>
      </div>

      {/* Compact Sticky Header */}
      <header className="site-header">
        <div className="container header-inner">
          <a className="brand" href="#home" onClick={() => setActiveSection("home")}>
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect width="28" height="28" rx="6" fill="#1F3A5F" />
              <path
                d="M8 9H20L9 19H20"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Zyra Solutions</span>
          </a>

          <nav className="desktop-nav" aria-label="Main navigation">
            <ul className="nav-links">
              {NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={item.href}
                      aria-current={isActive ? "location" : undefined}
                      className={isActive ? "is-active" : undefined}
                      onClick={() => setActiveSection(item.id)}
                    >
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="header-actions">
            <Link href="/login" className="btn btn-primary btn-sm portal-link-badge">
              Employee Portal
            </Link>
          </div>

          <button
            type="button"
            className="menu-button"
            id="menu-button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? (
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
            ) : (
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            )}
          </button>
        </div>

        <nav
          className={`mobile-nav${mobileOpen ? " is-open" : ""}`}
          id="mobile-nav"
          aria-label="Mobile navigation"
          hidden={!mobileOpen}
        >
          <ul className="mobile-nav-list">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={item.href}
                    aria-current={isActive ? "location" : undefined}
                    className={isActive ? "is-active" : undefined}
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileOpen(false);
                    }}
                  >
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ul>
          <Link
            href="/login"
            className="btn btn-primary mobile-nav-cta"
            onClick={() => setMobileOpen(false)}
          >
            Employee Portal
          </Link>
        </nav>
      </header>

<main id="main-content">
        
        <section className="hero" id="home" aria-labelledby="hero-title">
            <div className="container hero-grid">
                <div>
                    <span className="section-label">IT &amp; Business Solutions</span>
                    <h1 className="hero-title" id="hero-title">Dependable IT and business solutions for growing
                        organisations.</h1>
                    <p className="hero-text">
                        Zyra Solutions delivers custom software, cloud migration, and office network setup for
                        established teams. We
                        build practical systems that keep day-to-day operations reliable as your business expands.
                    </p>
                    <div className="hero-actions">
                        <a className="btn btn-primary" href="#contact">Request a Consultation</a>
                        <a className="btn btn-secondary" href="#services">View Services</a>
                    </div>
                    <ul className="hero-trust">
                        <li>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                            </svg>
                            <span>Transparent pricing</span>
                        </li>
                        <li>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                            </svg>
                            <span>Clear timelines</span>
                        </li>
                        <li>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                            </svg>
                            <span>Ongoing support</span>
                        </li>
                    </ul>
                </div>

                <div className="hero-diagram" id="hero-diagram">
                    <div className="diagram-stage" id="diagram-stage">
                        <svg className="diagram-svg" id="diagram-svg" aria-hidden="true">
                            <defs>
                                <pattern id="diagram-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                                    <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#E2E8F0" strokeWidth="1" />
                                </pattern>
                            </defs>
                            <rect width="100%" height="100%" fill="url(#diagram-grid)" opacity="0.7" />
                            <g className="diagram-lines" id="diagram-lines">
                                <line className="diagram-dashed" id="dash-top" stroke="#E2E8F0" strokeWidth="1"
                                    stroke-dasharray="4 4" />
                                <line className="diagram-dashed" id="dash-bottom" stroke="#E2E8F0" strokeWidth="1"
                                    stroke-dasharray="4 4" />
                                <line className="diagram-line" data-line="software" />
                                <line className="diagram-line" data-line="cloud" />
                                <line className="diagram-line" data-line="network" />
                                <line className="diagram-line" data-line="support" />
                                <circle className="diagram-dot" id="diagram-dot" r="3.5" />
                            </g>
                        </svg>

                        <button type="button" className="diagram-node" data-service="software"
                            aria-label="Custom Software, show details" aria-pressed="false">
                            <svg className="diagram-node-icon" width="20" height="20" viewBox="0 0 24 24" fill="none"
                                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                aria-hidden="true">
                                <polyline points="16 18 22 12 16 6" />
                                <polyline points="8 6 2 12 8 18" />
                            </svg>
                            <span className="diagram-node-title">Custom Software</span>
                            <span className="diagram-node-desc">Web and mobile applications built around your
                                processes.</span>
                        </button>

                        <button type="button" className="diagram-node" data-service="cloud"
                            aria-label="Cloud Migration, show details" aria-pressed="false">
                            <svg className="diagram-node-icon" width="20" height="20" viewBox="0 0 24 24" fill="none"
                                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                aria-hidden="true">
                                <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" />
                            </svg>
                            <span className="diagram-node-title">Cloud Migration</span>
                            <span className="diagram-node-desc">Move systems to the cloud with minimal downtime.</span>
                        </button>

                        <button type="button" className="diagram-hub" id="diagram-hub"
                            aria-label="Zyra Solutions overview, reset diagram">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="9" />
                                <circle cx="12" cy="12" r="3" />
                            </svg>
                            <span className="diagram-hub-label">Zyra Solutions</span>
                        </button>

                        <button type="button" className="diagram-node" data-service="network"
                            aria-label="Network Setup, show details" aria-pressed="false">
                            <svg className="diagram-node-icon" width="20" height="20" viewBox="0 0 24 24" fill="none"
                                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                aria-hidden="true">
                                <rect x="3" y="4" width="18" height="6" rx="1.5" />
                                <rect x="3" y="14" width="18" height="6" rx="1.5" />
                                <line x1="7" y1="7" x2="7.01" y2="7" />
                                <line x1="7" y1="17" x2="7.01" y2="17" />
                            </svg>
                            <span className="diagram-node-title">Network Setup</span>
                            <span className="diagram-node-desc">Office networks, security, and device configuration.</span>
                        </button>

                        <button type="button" className="diagram-node" data-service="support"
                            aria-label="Support and Maintenance, show details" aria-pressed="false">
                            <svg className="diagram-node-icon" width="20" height="20" viewBox="0 0 24 24" fill="none"
                                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                aria-hidden="true">
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                <polyline points="9 12 11 14 15 10" />
                            </svg>
                            <span className="diagram-node-title">Support and Maintenance</span>
                            <span className="diagram-node-desc">Monitoring, updates, and a responsive help desk.</span>
                        </button>
                    </div>

                    <div className="diagram-panel" aria-live="polite">
                        <div className="diagram-panel-body" id="diagram-panel-body">
                            <p className="diagram-panel-empty">Select a service to see how we work with it.</p>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        
        <section className="stats-strip" aria-label="Company metrics">
            <div className="container">
                
                <dl className="stats-grid">
                    <div className="stat-item">
                        <dt className="stat-label">Projects delivered</dt>
                        <dd className="stat-value">120+</dd>
                    </div>
                    <div className="stat-item">
                        <dt className="stat-label">Clients served</dt>
                        <dd className="stat-value">60+</dd>
                    </div>
                    <div className="stat-item">
                        <dt className="stat-label">Years in operation</dt>
                        <dd className="stat-value">8</dd>
                    </div>
                    <div className="stat-item">
                        <dt className="stat-label">Support coverage</dt>
                        <dd className="stat-value">24/7</dd>
                    </div>
                </dl>
            </div>
        </section>

        
        <section className="section" id="services" aria-labelledby="services-title">
            <div className="container">
                <div className="section-header" data-reveal>
                    <span className="section-label">Our Services</span>
                    <h2 className="section-title" id="services-title">Practical technology services built for business
                        reliability
                    </h2>
                    <p className="section-intro">Every engagement is scoped around measurable operational needs, clear
                        documentation,
                        and long-term maintainability.</p>
                </div>

                <div className="services-grid">
                    <article className="service-card" id="service-software" data-reveal>
                        <svg className="icon-line" width="24" height="24" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                            aria-hidden="true">
                            <polyline points="16 18 22 12 16 6" />
                            <polyline points="8 6 2 12 8 18" />
                        </svg>
                        <h3>Web Development</h3>
                        <p>Company websites, client portals, and internal web tools engineered for speed, security, and
                            straightforward editing.</p>
                        <a className="service-link" href="#contact">Learn more &rarr;</a>
                    </article>

                    <article className="service-card" data-reveal>
                        <svg className="icon-line" width="24" height="24" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                            aria-hidden="true">
                            <rect x="6" y="2" width="12" height="20" rx="2" />
                            <line x1="12" y1="18" x2="12.01" y2="18" />
                        </svg>
                        <h3>Mobile Applications</h3>
                        <p>Dependable iOS and Android software that connects field teams, warehouse staff, and customers
                            to core
                            systems.</p>
                        <a className="service-link" href="#contact">Learn more &rarr;</a>
                    </article>

                    <article className="service-card" id="service-cloud" data-reveal>
                        <svg className="icon-line" width="24" height="24" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                            aria-hidden="true">
                            <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" />
                        </svg>
                        <h3>Cloud and DevOps</h3>
                        <p>Structured cloud migration, automated backups, and server monitoring designed to lower risk
                            and hosting
                            waste.</p>
                        <a className="service-link" href="#contact">Learn more &rarr;</a>
                    </article>

                    <article className="service-card" id="service-consulting" data-reveal>
                        <svg className="icon-line" width="24" height="24" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                            aria-hidden="true">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 8v4l3 2" />
                        </svg>
                        <h3>IT Consulting</h3>
                        <p>Independent system audits, network setup planning, and software selection advice grounded in
                            your budget.
                        </p>
                        <a className="service-link" href="#contact">Learn more &rarr;</a>
                    </article>

                    <article className="service-card" data-reveal>
                        <svg className="icon-line" width="24" height="24" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                            aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <line x1="3" y1="9" x2="21" y2="9" />
                            <line x1="9" y1="21" x2="9" y2="9" />
                        </svg>
                        <h3>UI/UX Design</h3>
                        <p>Accessible layouts and clear workflows that reduce training time and help users finish tasks
                            without
                            friction.</p>
                        <a className="service-link" href="#contact">Learn more &rarr;</a>
                    </article>

                    <article className="service-card" id="service-support" data-reveal>
                        <svg className="icon-line" width="24" height="24" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                            aria-hidden="true">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                            <polyline points="9 12 11 14 15 10" />
                        </svg>
                        <h3>Maintenance and Support</h3>
                        <p>Routine website maintenance, security patching, and responsive helpdesk support long after
                            launch day.
                        </p>
                        <a className="service-link" href="#contact">Learn more &rarr;</a>
                    </article>
                </div>
            </div>
        </section>

        
        <section className="section" id="about" aria-labelledby="about-title" style={{ borderTop: "1px solid var(--border)" }}>
            <div className="container about-grid">
                <div className="about-copy" data-reveal>
                    <span className="section-label">About Zyra Solutions</span>
                    <h2 className="section-title" id="about-title">Senior technical leadership without unnecessary overhead
                    </h2>
                    <p>
                        Zyra Solutions is an independent IT consultancy and software engineering practice serving
                        mid-sized
                        businesses, professional firms, and regional operations. Our mission is to give growing
                        organisations
                        dependable systems they can understand and run with confidence.
                    </p>
                    <p>
                        Rather than handing projects to junior teams, senior architects and developers stay involved
                        from discovery
                        through deployment. We document our work clearly and build to open standards so you retain full
                        control of
                        your infrastructure.
                    </p>
                </div>

                <ul className="values-list" aria-label="Core values">
                    <li className="value-item" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        </svg>
                        <div>
                            <h3>Integrity</h3>
                            <p>Plain-spoken advice on scope, security, and cost, with recommendations based strictly on
                                what your
                                business needs.</p>
                        </div>
                    </li>

                    <li className="value-item" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="16" rx="2" />
                            <polyline points="8 12 11 15 16 9" />
                        </svg>
                        <div>
                            <h3>Accountability</h3>
                            <p>Written milestones, predictable reporting, and direct ownership of outcomes from initial
                                planning
                                through post-launch support.</p>
                        </div>
                    </li>

                    <li className="value-item" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" />
                            <polyline points="9 12 11 14 15 10" />
                        </svg>
                        <div>
                            <h3>Quality</h3>
                            <p>Clean architecture, thorough testing, and structured handover documentation so systems
                                remain reliable
                                over time.</p>
                        </div>
                    </li>
                </ul>
            </div>
        </section>

        
        <section className="section section-band" id="why-us" aria-labelledby="why-title">
            <div className="container">
                <div className="section-header" data-reveal>
                    <span className="section-label">Why Choose Us</span>
                    <h2 className="section-title" id="why-title">Built for consistency, clarity, and long-term value</h2>
                </div>

                <div className="why-grid">
                    <article className="why-card" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                            <circle cx="9" cy="7" r="4" />
                            <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                        </svg>
                        <h3>Experienced team</h3>
                        <p>Work directly with senior engineers and consultants who have delivered production systems
                            across
                            regulated industries.</p>
                    </article>

                    <article className="why-card" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="2" y="5" width="20" height="14" rx="2" />
                            <line x1="2" y1="10" x2="22" y2="10" />
                        </svg>
                        <h3>Transparent pricing</h3>
                        <p>Itemized proposals and agreed milestone billing ensure you know the full investment before
                            work begins.
                        </p>
                    </article>

                    <article className="why-card" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" />
                            <polyline points="12 7 12 12 15 14" />
                        </svg>
                        <h3>On-time delivery</h3>
                        <p>Weekly progress reviews and realistic scheduling keep launches steady and aligned with your
                            operational
                            calendar.</p>
                    </article>

                    <article className="why-card" data-reveal>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                        <h3>Dedicated support</h3>
                        <p>Direct access to engineers familiar with your systems ensures issues are resolved quickly
                            without ticket
                            runaround.</p>
                    </article>
                </div>
            </div>
        </section>

        
        <section className="section" id="process" aria-labelledby="process-title">
            <div className="container">
                <div className="section-header" data-reveal>
                    <span className="section-label">How We Work</span>
                    <h2 className="section-title" id="process-title">A structured four-step delivery process</h2>
                </div>

                <ol className="process-list">
                    <li className="process-step" data-reveal>
                        <span className="process-num" aria-hidden="true">1</span>
                        <h3>Understand</h3>
                        <p>We review your current infrastructure, business goals, and team workflows in detail.</p>
                    </li>

                    <li className="process-step" data-reveal>
                        <span className="process-num" aria-hidden="true">2</span>
                        <h3>Plan</h3>
                        <p>You receive a written architecture plan, delivery schedule, and fixed-scope estimate.</p>
                    </li>

                    <li className="process-step" data-reveal>
                        <span className="process-num" aria-hidden="true">3</span>
                        <h3>Deliver</h3>
                        <p>We build, test, and deploy in scheduled increments with regular stakeholder check-ins.</p>
                    </li>

                    <li className="process-step" data-reveal>
                        <span className="process-num" aria-hidden="true">4</span>
                        <h3>Support</h3>
                        <p>After handover, we provide monitoring, staff guidance, and scheduled maintenance.</p>
                    </li>
                </ol>
            </div>
        </section>

        
        <section className="section section-band" id="testimonials" aria-labelledby="testimonials-title">
            <div className="container">
                <div className="section-header" data-reveal>
                    <span className="section-label">Client Feedback</span>
                    <h2 className="section-title" id="testimonials-title">What client teams say about working with us</h2>
                </div>

                
                <div className="testimonials-grid">
                    <figure className="testimonial-card" data-reveal>
                        <blockquote className="testimonial-quote">
                            &ldquo;Zyra Solutions handled our cloud migration over a single weekend with zero lost records.
                            Their written
                            documentation made staff training straightforward.&rdquo;
                        </blockquote>
                        <figcaption className="testimonial-author">
                            <span className="avatar-initials" aria-hidden="true">MH</span>
                            <div>
                                <div className="author-name">Martin Hollis</div>
                                <div className="author-role">Operations Director, Hollis Freight Group</div>
                            </div>
                        </figcaption>
                    </figure>

                    <figure className="testimonial-card" data-reveal>
                        <blockquote className="testimonial-quote">
                            &ldquo;They rebuilt our client portal on schedule and within the quoted fee. Having direct access
                            to the
                            engineers who built it has saved us hours every month.&rdquo;
                        </blockquote>
                        <figcaption className="testimonial-author">
                            <span className="avatar-initials" aria-hidden="true">RN</span>
                            <div>
                                <div className="author-name">Rachel Nordin</div>
                                <div className="author-role">Managing Partner, Nordin &amp; Co. Accounting</div>
                            </div>
                        </figcaption>
                    </figure>

                    <figure className="testimonial-card" data-reveal>
                        <blockquote className="testimonial-quote">
                            &ldquo;Our regional office network setup and ongoing website maintenance are finally predictable.
                            Nothing feels
                            rushed, and issues are caught early.&rdquo;
                        </blockquote>
                        <figcaption className="testimonial-author">
                            <span className="avatar-initials" aria-hidden="true">DK</span>
                            <div>
                                <div className="author-name">Daniel Kowalski</div>
                                <div className="author-role">Head of Administration, Midland Supply Co.</div>
                            </div>
                        </figcaption>
                    </figure>
                </div>
            </div>
        </section>

        
        <section className="cta-band" aria-labelledby="cta-title">
            <div className="container cta-inner" data-reveal>
                <div>
                    <h2 id="cta-title">Let&apos;s discuss your next project.</h2>
                    <p>Speak directly with a senior consultant about your timeline, scope, and technical requirements.
                    </p>
                </div>
                <a className="btn btn-white" href="#contact">Request a Consultation</a>
            </div>
        </section>

        
        <section className="section" id="contact" aria-labelledby="contact-title">
            <div className="container">
                <div className="section-header" data-reveal>
                    <span className="section-label">Contact</span>
                    <h2 className="section-title" id="contact-title">Request a consultation or ask a question</h2>
                    <p className="section-intro">Send a brief note about your project or support needs. We respond to all
                        enquiries
                        within one business day.</p>
                </div>

                <div className="contact-grid">
                    <form className="contact-form" id="contact-form" noValidate data-reveal>
                        <div className="form-success" id="form-success" role="status" aria-live="polite" tabIndex={-1}>
                        </div>

                        <div className="form-field">
                            <label htmlFor="contact-name">Full Name</label>
                            <input type="text" id="contact-name" name="name" autoComplete="name" required
                                aria-describedby="name-error" />
                            <span className="field-error" id="name-error"></span>
                        </div>

                        <div className="form-field">
                            <label htmlFor="contact-email">Work Email</label>
                            <input type="email" id="contact-email" name="email" autoComplete="email" required
                                aria-describedby="email-error" />
                            <span className="field-error" id="email-error"></span>
                        </div>

                        <div className="form-field">
                            <label htmlFor="contact-phone">Phone Number (optional)</label>
                            <input type="tel" id="contact-phone" name="phone" autoComplete="tel"
                                aria-describedby="phone-error" />
                            <span className="field-error" id="phone-error"></span>
                        </div>

                        <div className="form-field">
                            <label htmlFor="contact-message">Project or Support Details</label>
                            <textarea id="contact-message" name="message" required
                                aria-describedby="message-error"></textarea>
                            <span className="field-error" id="message-error"></span>
                        </div>

                        <div>
                            <button type="submit" className="btn btn-primary">Request a Consultation</button>
                        </div>
                    </form>

                    <aside className="contact-details" aria-label="Office contact details" data-reveal>
                        <h3>Office Details</h3>
                        
                        <dl className="details-list">
                            <div className="detail-row">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                    aria-hidden="true">
                                    <path
                                        d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                                    <polyline points="22,6 12,13 2,6" />
                                </svg>
                                <div>
                                    <dt>Email</dt>
                                    <dd><a href="mailto:sahilpandit590@gmail.com">sahilpandit590@gmail.com</a></dd>
                                </div>
                            </div>

                            <div className="detail-row">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                    aria-hidden="true">
                                    <path
                                        d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                                </svg>
                                <div>
                                    <dt>Phone</dt>
                                    <dd><a href="tel:+919032742059">+91 90327 42059</a></dd>
                                </div>
                            </div>

                            <div className="detail-row">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                    aria-hidden="true">
                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                    <circle cx="12" cy="10" r="3" />
                                </svg>
                                <div>
                                    <dt>Address</dt>
                                    <dd>Centenary Colony(Po), Pannur (Vill), Ramagiri (Mdl), Peddapalle, Telangana,
                                        India-505212</dd>
                                </div>
                            </div>

                            <div className="detail-row">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                                    aria-hidden="true">
                                    <circle cx="12" cy="12" r="9" />
                                    <polyline points="12 7 12 12 15 14" />
                                </svg>
                                <div>
                                    <dt>Working Hours</dt>
                                    <dd>Monday to Friday, 9:00 AM – 5:30 PM IST</dd>
                                </div>
                            </div>
                        </dl>
                    </aside>
                </div>
            </div>
        </section>
    </main>

<footer className="site-footer">
        <div className="container">
            <div className="footer-grid">
                <div>
                    <span className="footer-brand">Zyra Solutions</span>
                    <p className="footer-desc">
                        Independent IT consulting, custom software engineering, and dependable infrastructure support
                        for growing
                        organisations.
                    </p>
                </div>

                <div>
                    <h3 className="footer-heading">Quick Links</h3>
                    <ul className="footer-list">
                        <li><a href="#home">Home</a></li>
                        <li><a href="#about">About</a></li>
                        <li><a href="#process">How We Work</a></li>
                        <li><a href="#contact">Contact</a></li>
                        <li><Link href="/login">Employee Portal</Link></li>
                    </ul>
                </div>

                <div>
                    <h3 className="footer-heading">Services</h3>
                    <ul className="footer-list">
                        <li><a href="#services">Web Development</a></li>
                        <li><a href="#services">Mobile Applications</a></li>
                        <li><a href="#services">Cloud and DevOps</a></li>
                        <li><a href="#services">IT Consulting</a></li>
                        <li><a href="#services">Maintenance and Support</a></li>
                    </ul>
                </div>

                <div>
                    <h3 className="footer-heading">Contact</h3>
                    
                    <ul className="footer-list">
                        <li><a href="mailto:sahilpandit590@gmail.com">sahilpandit590@gmail.com</a></li>
                        <li><a href="tel:+919032742059">+91 90327 42059</a></li>
                        <li>Centenary Colony(Po), Pannur (Vill), Ramagiri (Mdl), Peddapalle, Telangana, India-505212
                        </li>
                    </ul>
                </div>
            </div>

            <div className="footer-bottom">
                <p>&copy; 2026 Zyra Solutions. All rights reserved.</p>
                <div className="footer-legal">
                    <Link href="/login">Employee Portal</Link>
                    <a href="#contact">Support</a>
                </div>
            </div>
        </div>
    </footer>
    </div>
  );
}
