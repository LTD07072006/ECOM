import type { Metadata } from "next";
import "../styles/hue-workspace.css";
import { HueWorkspace } from "../../features/hue/HueWorkspace";

export const metadata: Metadata = {
	title: "Huế · Bản đồ địa bàn phường, xã",
	description:
		"Bản đồ tra cứu 40 phường, xã của thành phố Huế: dân số theo hồ sơ sắp xếp 2025, đường và kiệt OpenStreetMap, điểm dịch vụ và mẫu điểm công ty.",
};

export default function HuePage() {
	return <HueWorkspace />;
}
