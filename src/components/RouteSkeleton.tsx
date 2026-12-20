import React from 'react';

export const RouteSkeleton: React.FC = () => (
  <div
    className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
    aria-busy="true"
    aria-label="Loading page"
  >
    <div className="skeleton mb-4 h-4 w-32 bg-[#0B132B]/10 dark:bg-[#FAF9F6]/10" />
    <div className="skeleton mb-8 h-9 w-64 max-w-full bg-[#0B132B]/10 dark:bg-[#FAF9F6]/10" />
    <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 lg:gap-8">
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <div
          key={idx}
          className="border border-[#0B132B]/8 bg-white/70 p-3 dark:border-[#D4AF37]/15 dark:bg-[#0B132B]/40"
        >
          <div className="skeleton aspect-[3/4] w-full bg-[#0B132B]/8 dark:bg-[#FAF9F6]/8" />
          <div className="skeleton mt-3 h-3 w-1/2 bg-[#0B132B]/10 dark:bg-[#FAF9F6]/10" />
          <div className="skeleton mt-2 h-4 w-5/6 bg-[#0B132B]/10 dark:bg-[#FAF9F6]/10" />
          <div className="skeleton mt-3 h-9 w-full bg-[#0B132B]/8 dark:bg-[#FAF9F6]/8" />
        </div>
      ))}
    </div>
  </div>
);
