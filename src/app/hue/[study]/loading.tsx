"use client";
import { useParams } from "next/navigation";
import { HueRouteLoading } from "@/features/hue/HueRouteLoading";
import type { StudyPage } from "@/features/hue/studies/study";

export default function Loading() {
	const { study } = useParams<{ study: StudyPage }>();
	return <HueRouteLoading page={study} />;
}
