-- The seeded demo accounts carry the names people see on screen: User and Expert.
-- One that was renamed by hand is left as it is.
UPDATE users SET name = 'Demo User' WHERE owner_type = 'student' AND name = 'Demo Student';
UPDATE users SET name = 'Demo Expert' WHERE owner_type = 'professor' AND name = 'Demo Professor';
