import React from 'react';
import { GitBranch, FlaskConical, GitPullRequest } from 'lucide-react';

const STEPS = [
  {
    step: '01',
    title: 'Index Java Classes & Dependencies',
    icon: GitBranch,
    description:
      'Clones any public GitHub repository, parses Maven/Gradle manifests, maps Java classes, methods, and internal dependency graphs.',
  },
  {
    step: '02',
    title: 'Hunt Bugs, Generate & Run JUnit Tests',
    icon: FlaskConical,
    description:
      'Tool-calling AI agent detects potential bugs, writes JUnit 5 regression tests, executes them on the JDK, and inspects real stack traces.',
  },
  {
    step: '03',
    title: 'Verify Fixes & Open Pull Requests',
    icon: GitPullRequest,
    description:
      'Applies surgical code patches, re-runs tests to prove failures turn green, generates unified git diffs, and creates GitHub Pull Requests.',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works-section" data-animate="how-it-works" className="w-full scroll-mt-16">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#FEFDFE]/15 pb-3">
        <h2 className="text-2xl sm:text-3xl font-bold text-[#FEFDFE] tracking-tight font-display">How It Works</h2>
        <p className="text-[#E4EBFE] text-sm font-sans">
          Autonomous backend engineering loop: inspect, test, diagnose, patch, verify, and ship.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.step}
              className="ocean-card svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors flex flex-col justify-between bg-[#012EA8]"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-9 h-9 rounded-lg bg-[#012487] border border-[#FEFDFE]/15 flex items-center justify-center text-[#C7FC02]">
                    <Icon className="w-4 h-4 text-[#C7FC02]" />
                  </div>
                  <span className="text-xl font-mono font-bold text-[#C7FC02]">{item.step}</span>
                </div>
                <h3 className="text-lg font-semibold font-display text-[#FEFDFE] mb-1.5">{item.title}</h3>
                <p className="text-sm text-[#E4EBFE] leading-relaxed font-sans">{item.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
