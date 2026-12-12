import { motion, type Variants } from "motion/react";
import Image from "next/image";
import printer from "@/public/assets/printer.png";
import { GoDownload } from "react-icons/go";

interface GeneratedPhotoProps {
    photo: string
}

const slideDown: Variants = {
    hidden: {
        opacity: 0,
        y: -60,
    },
    visible: {
        opacity: 1,
        y: 0,
        transition: {
            duration: 2,
            ease: "easeOut",
        },
    },
};

export default function GeneratedPhoto({photo}:GeneratedPhotoProps) {
    return (
        <div className="w-full h-dvh overflow-hidden p-4 flex flex-col md:flex-row items-center justify-center gap-4 md:gap-24">
            <div className="flex-1 min-h-0 md:flex-none md:h-full aspect-[1/3.2775] shrink-0 flex flex-col items-center">
                <Image
                    src={printer}
                    alt="Printer preview"
                    className="relative z-10 w-[128.22%] max-w-none h-auto shrink-0"
                />
                <motion.div
                    className="w-full aspect-[1/3] -mt-[14.99%]"
                    variants={slideDown}
                    initial="hidden"
                    whileInView="visible"
                    viewport={{ once: true, amount: 0.3 }}
                >
                    <Image
                        src={photo}
                        alt="Photobooth strip"
                        width={600}
                        height={1800}
                        className="w-full h-full object-contain"
                    />
                </motion.div>
            </div>

            <a href={photo} target="_blank" download
                className="bg-black px-4 py-3 md:px-12 md:py-4 text-white rounded-lg
                    flex items-center justify-center gap-2 cursor-pointer shrink-0">
                <GoDownload />
                Download
            </a>
        </div>
    )
}