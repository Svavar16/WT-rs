-- The weight the user is aiming for, in kg; NULL means no goal.
ALTER TABLE users ADD COLUMN goal_weight REAL;
