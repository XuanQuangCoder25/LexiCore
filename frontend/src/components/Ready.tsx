import React from "react";
import { ArrowDown } from "lucide-react";
import { Words } from "./Words";
import styles from "./Ready.module.css";

interface ReadyProps {
  cardUrl: string;
  onNavigate: (tabId?: string) => void;
}

export const Ready: React.FC<ReadyProps> = ({ cardUrl, onNavigate }) => {
  return (
    <section className={styles.ready} data-ready="section">
      {/* Background Giant Wordmark */}
      <div className={styles.wordmarkWrapper} data-ready="wordmark">
        <img
          src="/wordmark.svg"
          alt="LEXICORE"
          className={styles.wordmarkImg}
        />
      </div>

      {/* 3D Smart Card Box */}
      <div className={styles.cardBox} data-ready="card-box">
        <div className={styles.floatWrapper} data-ready="float-wrapper">
          <img
            src={cardUrl}
            alt="LexiCore 3D Smart Flashcard & Arena Pass"
            className={styles.cardImg}
            data-ready="card-img"
          />
        </div>
      </div>

      {/* Headlines (one h2 with two absolute spans) */}
      <h2 aria-label="Fluency Unlocked Before You Speak">
        <span
          className={styles.headlineUnlocked}
          aria-hidden="true"
          data-ready="unlocked"
        >
          <Words text="Fluency Unlocked" className={styles.readyWord} />
        </span>
        <span
          className={styles.headlineSpeak}
          aria-hidden="true"
          data-ready="speak"
        >
          <Words text="Before You Speak" className={styles.readyWord} />
        </span>
      </h2>

      {/* "SRS + AI" Pill */}
      <a
        href="#flashcards"
        className={styles.srsPill}
        data-ready="pill"
        onClick={(e) => {
          e.preventDefault();
          onNavigate("flashcards");
        }}
      >
        <svg
          className={styles.plusIcon}
          viewBox="0 0 22 22"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="11"
            cy="11"
            r="7.5"
            stroke="currentColor"
            strokeWidth="1.35"
          />
          <path
            d="M11 7.6V14.4M7.6 11H14.4"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
        <span className={styles.srsText}>SRS + AI</span>
      </a>

      {/* Lead Text on Screen 2 */}
      <p className={styles.readyText} data-ready="text">
        Build custom decks in your Private Space, clone top courses from
        Creators, challenge friends in 1v1 vocabulary battles, and never miss a
        review.
      </p>

      {/* Dark Action CTA */}
      <a
        href="#start"
        className={styles.startBtn}
        data-ready="button"
        onClick={(e) => {
          e.preventDefault();
          onNavigate("dashboard");
        }}
      >
        Start learning for free
      </a>

      {/* Scroll indicator */}
      <div className={styles.scrollMore} data-ready="scroll">
        <span>Scroll down for more</span>
        <ArrowDown className={styles.scrollArrow} aria-hidden="true" />
      </div>
    </section>
  );
};
