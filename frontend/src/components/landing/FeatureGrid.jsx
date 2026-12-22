import React from 'react';
import { Network, Bug, FlaskConical, Wrench, GitPullRequest, Terminal } from 'lucide-react';

const FEATURES = [
  {
    icon: Network,
    title: 'Java Class & Dependency Graph',
    description: 'Parses pom.xml, Gradle builds, packages, methods, and cross-class edges into interactive Mermaid graphs.',
  },
  {
    icon: Bug,
    title: 'Grounded Bug Detection',
    description: 'Finds real NullPointerExceptions, off-by-one boundaries, integer division bugs, and String == issues.',
  },
  {
    icon: FlaskConical,
    title: 'JUnit 5 Generation & Execution',
    description: 'Writes compilable JUnit 5 tests and executes them on a real JDK via Maven, Gradle, or javac + JUnit 5.',
  },
  {
    icon: Terminal,
    title: 'Real Failure Analysis',
    description: 'Parses Surefire/JUnit XML reports and stack traces to diagnose root causes with exact line numbers.',
  },
  {
    icon: Wrench,
    title: 'Test-Verified Code Patches',
    description: 'Applies minimal patches in a sandboxed clone and re-runs the test suite to prove failing tests pass.',
  },
  {
    icon: GitPullRequest,
    title: 'GitHub Pull Request Creation',
    description: 'Creates branches (auto-forking when needed), commits verified fixes + tests, and opens PRs via GitHub API.',
  },
];

export default function FeatureGrid() {
  return (
    <section className="w-full">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#FEFDFE]/15 pb-3">
        <h2 className="text-2xl sm:text-3xl font-bold text-[#FEFDFE] tracking-tight font-display">Capabilities</h2>
        <p className="text-[#E4EBFE] text-sm font-sans">
          Backend engineering, tool-calling agent orchestration, real JVM testing, and GitHub automation.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {FEATURES.map((feature, idx) => {
          const Icon = feature.icon;
          return (
            <div
              key={idx}
              data-animate="feature-card"
              className="svz-panel p-5 rounded-xl border border-[#FEFDFE]/20 hover:border-[#C7FC02]/60 transition-colors flex flex-col justify-between bg-[#012EA8]"
            >
              <div>
                <div className="w-9 h-9 rounded-lg bg-[#012487] border border-[#FEFDFE]/15 flex items-center justify-center text-[#C7FC02] mb-3">
                  <Icon className="w-4 h-4 text-[#C7FC02]" />
                </div>
                <h3 className="text-lg font-semibold font-display text-[#FEFDFE] mb-1.5">{feature.title}</h3>
                <p className="text-sm text-[#E4EBFE] leading-relaxed font-sans">{feature.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
