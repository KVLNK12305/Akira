import { toast } from "sonner";

export const notify = (message, type = "success") => (type === "error" ? toast.error(message) : toast.success(message));
