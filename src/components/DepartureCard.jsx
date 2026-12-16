import React from "react";
import { CalendarDays } from "lucide-react";
import TourCard from "@/components/TourCard.jsx";
import { typeColors } from "@/components/TourDetails.jsx";
import { useI18n } from "@/i18n/I18nProvider";

export function getLocalTourDate(date) {
  if (!date) return null;
  return new Date(date.includes("T") ? date : `${date}T00:00:00`);
}

export function isUpcomingDeparture(tour, today = new Date()) {
  const end = getLocalTourDate(tour.endDate || tour.date);
  const day = new Date(today);
  day.setHours(0, 0, 0, 0);
  return !end || end >= day;
}

function formatTourDate(tour, dateLocale, fallback) {
  const start = getLocalTourDate(tour.date);
  if (!start) return fallback;
  if (!tour.endDate) {
    return start.toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" });
  }
  const end = getLocalTourDate(tour.endDate);
  return `${start.toLocaleDateString(dateLocale, { day: "numeric", month: "long" })} – ${end.toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" })}`;
}

export default function DepartureCard({ tour, concluded = false }) {
  const { t, route, localeMeta } = useI18n();
  return (
    <article className={`flex h-full flex-col border border-[#1C1814]/15 ${concluded ? "opacity-90 grayscale-[25%]" : ""}`}>
      <div className="flex min-h-[3rem] items-center justify-between gap-3 border-b border-[#1C1814]/15 bg-[#1C1814]/[0.04] px-4 py-2 font-button text-xs uppercase tracking-[0.15em] text-[#1C1814]/75">
        <span className="flex items-center gap-2">
          <CalendarDays size={14} className={concluded ? "text-[#1C1814]/40" : "text-[#A0612A]"} aria-hidden="true" />
          {formatTourDate(tour, localeMeta.dateLocale, t("Su richiesta"))}
        </span>
        {concluded && <span className="flex-none border border-[#1C1814]/25 px-2.5 py-1 text-[10px] text-[#1C1814]/55">{t("Concluso")}</span>}
      </div>
      <div className="grow">
        <TourCard tour={tour} color={typeColors[tour.type] || "#A0612A"} detailPath={route("eventDetail", { slug: tour.slug })} />
      </div>
    </article>
  );
}
