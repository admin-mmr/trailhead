-- Revert of the 12-08 district cleanup (old names merged into canonical districts).
-- Generated from live values immediately before the UPDATE. Run with mysql-mmr.
-- UpdatedAt is not restored (it was bumped by the cleanup).
UPDATE members SET District = 'Bronx' WHERE MemberID = 'A0176' AND District = 'Manhattan';
UPDATE members SET District = 'NYC' WHERE MemberID = 'A0595' AND District = 'Manhattan';
UPDATE members SET District = 'Bronx' WHERE MemberID = 'A0614' AND District = 'Manhattan';
UPDATE members SET District = 'Bronx' WHERE MemberID = 'A0621' AND District = 'Manhattan';
UPDATE members SET District = 'Nassau' WHERE MemberID = 'A0635' AND District = 'Long Island';
UPDATE members SET District = 'Suffolk County' WHERE MemberID = 'A0638' AND District = 'Long Island';
UPDATE members SET District = 'Nassau' WHERE MemberID = 'A0640' AND District = 'Long Island';
UPDATE members SET District = 'Great Neck Long Island' WHERE MemberID = 'A0644' AND District = 'Great Neck';
UPDATE members SET District = 'Mineola, Nassau County, Long Island' WHERE MemberID = 'A0649' AND District = 'Long Island';
UPDATE members SET District = 'NJ' WHERE MemberID = 'A0663' AND District = 'New Jersey (excl. JC)';
