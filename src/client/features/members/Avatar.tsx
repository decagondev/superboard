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
      // keyed on the name (not the random id) so a person keeps one colour across databases and screenshots
      data-user={userId}
      style={{ backgroundColor: avatarColor(name) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${
        size === "sm" ? "h-5 w-5 text-[9px]" : "h-7 w-7 text-xs"
      }`}
    >
      {initials(name)}
    </span>
  );
}
