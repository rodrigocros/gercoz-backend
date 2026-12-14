const CODE_PATTERN = /^DV-(\d{4})-(\d+)$/;

export const buildDeviationCode = (
  year: number,
  existingCodes: string[],
): string => {
  const prefix = `DV-${year}-`;
  const max = existingCodes.reduce((highest, code) => {
    const match = CODE_PATTERN.exec(code);
    if (!match || Number(match[1]) !== year) return highest;
    return Math.max(highest, Number(match[2]));
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
};
