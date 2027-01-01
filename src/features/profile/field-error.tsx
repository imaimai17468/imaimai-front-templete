/** The message a refused field shows under it, or nothing while it has none. */
export const FieldError = ({
  id,
  message,
}: {
  readonly id: string;
  readonly message: string | undefined;
}) => {
  if (message === undefined) {
    return null;
  }

  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
};
