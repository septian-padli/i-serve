'use client';

import * as React from 'react';
import { Mic } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import { PreviewTag, SectionHeading } from './shared';

export function ActivitySection({ copy }: { copy: LandingCopy }) {
  const { questions } = copy.activity;
  const total = questions.length;
  const [activeIndex, setActiveIndex] = React.useState(0);
  const sectionRef = React.useRef<HTMLElement>(null);
  const [inView, setInView] = React.useState(false);

  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.35 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const [cycle, setCycle] = React.useState(0);

  React.useEffect(() => {
    if (!inView) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [inView, total, cycle]);

  const selectQuestion = (index: number) => {
    setActiveIndex(index);
    setCycle((prev) => prev + 1);
  };

  const current = questions[activeIndex] ?? questions[0];

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key === 'ArrowRight') {
      selectQuestion((index + 1) % total);
    } else if (event.key === 'ArrowLeft') {
      selectQuestion((index - 1 + total) % total);
    } else if (event.key === 'Home') {
      selectQuestion(0);
    } else if (event.key === 'End') {
      selectQuestion(total - 1);
    }
  };

  return (
    <section
      ref={sectionRef}
      id="scene-activity"
      data-scene="activity"
      data-polarity="light"
      aria-labelledby="scene-activity-title"
      className="landing-section relative"
    >
      <div className="landing-wrap">
        <div
          className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-end"
          data-reveal
        >
          <SectionHeading
            id="scene-activity-title"
            titleLead={copy.activity.titleLead}
            titleAccent={copy.activity.titleAccent}
          />
          <div className="flex flex-col gap-3 lg:pb-2">
            <p className="landing-lead">{copy.activity.description}</p>
            <p className="landing-note">{copy.activity.tabHint}</p>
          </div>
        </div>

        <div className="mt-12 lg:mt-16">
          <div
            role="tablist"
            aria-label={copy.activity.progressLabel}
            className="landing-activity__rail"
            data-reveal-group
            data-reveal-stagger="0.06"
          >
            {questions.map((item, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={item.stage}
                  type="button"
                  role="tab"
                  id={`activity-tab-${item.stage}`}
                  aria-selected={selected}
                  aria-controls={`activity-panel-${item.stage}`}
                  onClick={() => selectQuestion(index)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  className="landing-activity__tab"
                  data-reveal-item
                >
                  <span className="landing-activity__num">{item.stage}</span>
                  <span className="landing-activity__focus">{item.focus}</span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`activity-panel-${current.stage}`}
            aria-labelledby={`activity-tab-${current.stage}`}
            className="landing-activity__panel"
            data-reveal
          >
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <span
                key={current.stage}
                className="landing-activity__swap text-[0.65rem] font-bold uppercase tracking-[0.16em]"
              >
                {current.focus}
              </span>
            </div>
            <div className="landing-activity__body relative mt-6">
              <div>
                <p
                  key={current.stage}
                  className="landing-activity__prompt landing-activity__swap"
                  lang="en"
                >
                  {current.prompt}
                </p>
              </div>
              <div className="landing-activity__session">
                <PreviewTag tone="activity">
                  <Mic aria-hidden="true" className="size-3.5" />
                  {copy.activity.previewTag}
                </PreviewTag>
                <div className="landing-activity__dots" aria-hidden="true">
                  {questions.map((item, index) => (
                    <span key={item.stage} data-on={index <= activeIndex} />
                  ))}
                </div>
                <p className="max-w-[36ch] text-xs leading-relaxed opacity-80">
                  {copy.activity.assessmentRule}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
