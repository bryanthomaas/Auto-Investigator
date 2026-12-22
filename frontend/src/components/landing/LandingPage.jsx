import React, { useRef } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import HeroInput from './HeroInput';
import HowItWorks from './HowItWorks';
import FeatureGrid from './FeatureGrid';
import OperationalGuide from './OperationalGuide';

gsap.registerPlugin(useGSAP);

export default function LandingPage({ onSubmit, loading }) {
  const containerRef = useRef(null);

  // One disciplined entrance on first load (45ms stagger, power3.out, compositor-only). Never scroll-fade cards.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        {
          isNormal: '(prefers-reduced-motion: no-preference)',
          isReduced: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const { isReduced } = context.conditions;
          const targets = '[data-enter]';
          if (isReduced) {
            gsap.set(targets, { autoAlpha: 1, y: 0 });
            return;
          }
          gsap.from(targets, {
            y: 12,
            autoAlpha: 0,
            duration: 0.28,
            stagger: 0.045,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          });
        }
      );
    },
    { scope: containerRef, dependencies: [] }
  );

  return (
    <div ref={containerRef} className="w-full flex flex-col gap-12 md:gap-14">
      <section className="w-full">
        <HeroInput onSubmit={onSubmit} loading={loading} />
      </section>

      <section className="w-full" data-enter>
        <HowItWorks />
      </section>

      <section className="w-full" data-enter>
        <FeatureGrid />
      </section>

      <section className="w-full" data-enter>
        <OperationalGuide />
      </section>
    </div>
  );
}
