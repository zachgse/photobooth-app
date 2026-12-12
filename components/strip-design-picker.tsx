"use client";

import React from "react";
import Image from "next/image";
import clsx from "clsx";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
    generatePhotoboothStrip,
    readStoredStripDesign,
    STRIP_DESIGNS,
    STRIP_DESIGN_STORAGE_KEY,
    type StripDesignId
} from "./photobooth-strip";

const subscribeStripDesign = (onChange: () => void) => {
    window.addEventListener("storage", onChange);
    return () => window.removeEventListener("storage", onChange);
};

export function StripDesignPicker() {
    const [previews, setPreviews] = React.useState<Partial<Record<StripDesignId, string>>>({});
    const value = React.useSyncExternalStore(
        subscribeStripDesign,
        readStoredStripDesign,
        () => "classic" as StripDesignId
    );

    const [direction, setDirection] = React.useState<1 | -1>(1);
    const reduceMotion = useReducedMotion();

    const onChange = (id: StripDesignId, dir: 1 | -1) => {
        setDirection(dir);
        localStorage.setItem(STRIP_DESIGN_STORAGE_KEY, id);
        window.dispatchEvent(new Event("storage"));
    };

    React.useEffect(() => {
        let cancelled = false;

        Promise.all(
            STRIP_DESIGNS.map(async ({ id }) => [id, await generatePhotoboothStrip({ photos: [], design: id })] as const)
        ).then((entries) => {
            if (!cancelled) setPreviews(Object.fromEntries(entries));
        }).catch(console.error);

        return () => {
            cancelled = true;
        };
    }, []);

    const count = STRIP_DESIGNS.length;
    const selectedIndex = Math.max(0, STRIP_DESIGNS.findIndex(({ id }) => id === value));
    const prev = STRIP_DESIGNS[(selectedIndex + count - 1) % count];
    const next = STRIP_DESIGNS[(selectedIndex + 1) % count];
    const current = STRIP_DESIGNS[selectedIndex];
    const visible = [prev, current, next];
    const hidden = STRIP_DESIGNS.filter(({ id }) => !visible.some((design) => design.id === id));

    const touchStartX = React.useRef<number | null>(null);

    const onTouchEnd = (e: React.TouchEvent) => {
        if (touchStartX.current === null) return;
        const delta = e.changedTouches[0].clientX - touchStartX.current;
        touchStartX.current = null;
        if (delta > 40) onChange(prev.id, -1);
        else if (delta < -40) onChange(next.id, 1);
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowLeft") onChange(prev.id, -1);
        else if (e.key === "ArrowRight") onChange(next.id, 1);
    };

    const slideVariants = {
        enter: (dir: number) => ({ opacity: 0, x: reduceMotion ? 0 : dir * 60 }),
        center: { opacity: 1, x: 0 },
        exit: (dir: number) => ({ opacity: 0, x: reduceMotion ? 0 : dir * -60 }),
    };

    const renderCard = ({ id, name }: (typeof STRIP_DESIGNS)[number], selected: boolean, dir: 1 | -1) => (
        <button
            type="button"
            onClick={() => onChange(id, dir)}
            className={clsx(
                "flex flex-col items-center bg-white rounded-2xl shadow-md cursor-pointer transition-all duration-300",
                selected
                    ? "gap-3 p-3 sm:p-4 border-2 border-gray-900"
                    : "gap-2 p-2 border border-gray-200 opacity-70 scale-95 hover:opacity-100"
            )}
        >
            <div
                className={clsx(
                    "aspect-[1/3] rounded-md bg-gray-100 overflow-hidden transition-all duration-300",
                    selected ? "w-[120px] sm:w-[150px] md:w-[180px]" : "w-[60px] sm:w-[80px] md:w-[100px]"
                )}
            >
                {previews[id] && (
                    <Image
                        src={previews[id]}
                        alt={name}
                        width={90}
                        height={270}
                        className="w-full h-full object-cover"
                        unoptimized
                    />
                )}
            </div>
            <span
                className={clsx(
                    "text-center leading-tight",
                    selected ? "text-base sm:text-lg font-bold text-gray-900" : "text-xs sm:text-sm text-gray-600"
                )}
            >
                {name}
            </span>
        </button>
    );

    const arrowClass =
        "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white text-gray-900 shadow-lg ring-1 ring-gray-200 cursor-pointer hover:bg-gray-100 transition-all";

    return (
        <div
            tabIndex={0}
            onKeyDown={onKeyDown}
            onTouchStart={(e) => {
                touchStartX.current = e.touches[0].clientX;
            }}
            onTouchEnd={onTouchEnd}
            className="py-2 outline-none"
        >
            <AnimatePresence mode="wait" initial={false} custom={direction}>
                <motion.div
                    key={value}
                    custom={direction}
                    variants={slideVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="flex items-center justify-center gap-2 sm:gap-4"
                >
                    <div className="relative shrink-0">
                        {renderCard(prev, false, -1)}
                        <button type="button" aria-label="Previous design" onClick={() => onChange(prev.id, -1)} className={arrowClass}>
                            <FaChevronLeft />
                        </button>
                    </div>
                    <div className="shrink-0">{renderCard(current, true, 1)}</div>
                    <div className="relative shrink-0">
                        {renderCard(next, false, 1)}
                        <button type="button" aria-label="Next design" onClick={() => onChange(next.id, 1)} className={arrowClass}>
                            <FaChevronRight />
                        </button>
                    </div>
                </motion.div>
            </AnimatePresence>
            <div className="sr-only">
                {hidden.map(({ id, name }) => (
                    <button key={id} type="button" onClick={() => onChange(id, 1)}>
                        <span>{name}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}
