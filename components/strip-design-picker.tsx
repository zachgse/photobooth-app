"use client";

import React from "react";
import Image from "next/image";
import clsx from "clsx";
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

    const onChange = (id: StripDesignId) => {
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

    return (
        <div className="flex gap-4 overflow-x-auto md:flex-wrap md:justify-center md:overflow-visible p-2">
            {STRIP_DESIGNS.map(({ id, name }) => (
                <button
                    key={id}
                    type="button"
                    onClick={() => onChange(id)}
                    className="flex flex-col items-center gap-2 shrink-0 cursor-pointer"
                >
                    <div
                        className={clsx(
                            "w-[90px] aspect-[1/3] rounded-md bg-gray-100 overflow-hidden",
                            value === id ? "ring-4 ring-blue-500" : "ring-1 ring-gray-300 hover:ring-blue-300"
                        )}
                    >
                        {previews[id] && (
                            <Image src={previews[id]} alt={name} width={90} height={270} unoptimized />
                        )}
                    </div>
                    <span className={clsx("text-sm", value === id ? "font-bold text-blue-500" : "text-gray-600")}>
                        {name}
                    </span>
                </button>
            ))}
        </div>
    );
}
