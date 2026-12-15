import { avatarColor, initials } from "./initials";

type Props = {
  userId: string;
  name: string;
  size?: "sm" | "md";
};

export function Avatar({ userId, name, size = "sm" }: Props) {
  return (
    <span
      data-testid="avatar"
      title={name}
      aria-label={`Assigned to ${name}`}
      style={{ backgroundColor: avatarColor(userId) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${
        size === "sm" ? "h-5 w-5 text-[9px]" : "h-7 w-7 text-xs"
      }`}
    >
      {initials(name)}
    </span>
  );
}
