// A professor as a student sees them named, whether or not the title is part of the name.
export const professorName = (name: string) => (/prof/i.test(name) ? name : `Prof. ${name}`);
