import React from "react";
import styles from "./Nav.module.css";

interface NavProps {
  theme: "light" | "dark";
  onNavigate: (tabId?: string) => void;
}

const LINKS = [
  { id: "courses", label: "Courses" },
  { id: "flashcards", label: "Flashcards" },
  { id: "arena", label: "PvP Arena" },
  { id: "community", label: "Community" },
  { id: "creator", label: "Creator" },
];

export const Nav: React.FC<NavProps> = ({ theme, onNavigate }) => {
  return (
    <header className={styles.nav} data-theme={theme} data-intro="nav">
      {/* Brand Logo: Official Whale Logo + LEXICORE */}
      <a
        href="/"
        className={styles.logo}
        title="Về trang chủ"
        aria-label="Về trang chủ LexiCore"
        onClick={(e) => {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      >
        <img
          src="/assets/logo_whale.png"
          alt="LexiCore"
          className={styles.logoImg}
        />
        <span className={styles.logoText}>LEXICORE</span>
      </a>

      {/* Centre Glass Navigation Pill */}
      <nav className={styles.centrePill} aria-label="Main navigation">
        {LINKS.map((link) => {
          const isActive =
            (theme === "light" && link.id === "courses") ||
            (theme === "dark" && link.id === "flashcards");

          return (
            <a
              key={link.id}
              href={`#${link.id}`}
              className={styles.navLink}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(link.id);
              }}
            >
              {link.label}
              <span
                className={`${styles.activeBar} ${
                  isActive ? styles.activeBarVisible : ""
                }`}
                aria-hidden="true"
              />
            </a>
          );
        })}
      </nav>

      {/* Right Account & Action CTA */}
      <div className={styles.rightRow}>
        <a
          href="#account"
          className={styles.accountPill}
          onClick={(e) => {
            e.preventDefault();
            onNavigate("account");
          }}
        >
          <svg
            className={styles.accountIcon}
            viewBox="0 0 23 23"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="11.5"
              cy="11.5"
              r="7.5"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <circle
              cx="11.5"
              cy="9.2"
              r="2.4"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <path
              d="M6.7 17.1C7.8 14.9 9.5 13.8 11.5 13.8C13.5 13.8 15.2 14.9 16.3 17.1"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
          <span className={styles.uiText}>Account</span>
        </a>

        <a
          href="#start"
          className={styles.startBtn}
          onClick={(e) => {
            e.preventDefault();
            onNavigate("start");
          }}
        >
          <span className={styles.uiText}>Start Learning</span>
        </a>
      </div>
    </header>
  );
};

