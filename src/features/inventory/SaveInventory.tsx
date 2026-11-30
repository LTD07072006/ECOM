"use client";

import { SaveToProject } from "../projects/SaveToProject";

export function SaveInventory({ id }: { id: string }) {
	return (
		<SaveToProject
			label="inventory.save"
			appendOnly
			makeChange={() => ({ kind: "inventory", action: "add", listingId: id })}
		/>
	);
}
