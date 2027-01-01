# Smart Roster Management System

**Name:** Chauhan Deepika Dwarika Kamlesh  

## 1. Project Links

- **Live Application:** https://roster-system-eight.vercel.app
- **Backend API:** https://roster-system-21x2.onrender.com
- **GitHub Repository:** https://github.com/deepikachauhan731-sketch/roster-system
- **Demo Video:** https://github.com/deepikachauhan731-sketch/roster-system/raw/refs/heads/main/smart-roster-demo.mp4
- **LinkedIn Profile:** https://www.linkedin.com/in/deepika-chauhan-247939456/

## 2. Demo Login Details

| Email | Role | Linked to | Password |
|---|---|---|---|
| rohan.deshmukh@rostercorp.example | Manager | Rohan Deshmukh | Roaster2027 |
| neha.kulkarni@rostercorp.example | Pod lead | Neha Kulkarni | Roaster2027 |
| amit.verma@rostercorp.example | Employee | Amit Verma | Roaster2027 |
| anjali.mehta@rostercorp.example | Employee | Anjali Mehta | Roaster2027 |
| fable.toys@brand.example | Brand viewer | Fable Toys | Roaster2027 |

## 3. About the Project

The Smart Roster Management System is a web application designed to make employee scheduling easier.

It helps managers create monthly employee rosters, manage employee availability, assign weekly offs and check whether every process has enough employees.

The main goal is to reduce manual work, avoid scheduling problems and help managers manage their teams more easily.

## 4. Main Features

- **Employee Management:** Add and manage employee details.
- **Pod Management:** Organise employees into pods with pod leads.
- **Brand and Process Management:** Manage different brands and their processes.
- **Employee Assignments:** Assign employees as main owners or backups for processes.
- **Monthly Roster Generation:** Generate employee schedules using fixed rules.
- **Leave Management:** Manage leave, comp-off and holidays.
- **Weekly Off Management:** Assign weekly offs while checking process coverage.
- **Coverage Checking:** Find processes that do not have enough employees.
- **Backup Suggestions:** Suggest available employees when coverage is missing.
- **Roster Review:** Allow managers to review and make changes before publishing.

## 5. Technology Used

| Technology | Purpose |
|---|---|
| React.js | Frontend |
| Node.js | Backend runtime |
| Express.js | Backend framework |
| MySQL | Database |

## 6. My Approach

I used fixed rules to generate the roster instead of using AI.

The system first checks employee availability, leave, comp-off and holidays. Then it assigns weekly offs and checks whether enough employees are available for each process.

After generating the roster, a separate checker finds problems and shows their reasons. It can also suggest possible backup employees.

The manager reviews the roster and makes the final decisions before publishing it.

## 7. Current Limitations

- The system may not always generate the best possible roster.
- The system does not plan shifts or check shift clashes.
- More automated tests are needed to check all scheduling rules.
- Roster generation and performance can be improved for larger teams.

## 8. Technical Questions and Answers

### 1. How did you model employees, brands, processes, pods, and their relationships?

I created separate database tables for employees, pods, brands, processes and assignments. Each brand can have different processes. Employees can belong to a pod, which has a pod lead. The assignments table connects employees with processes and shows whether they are the main person or a backup. One employee can handle many processes, and one process can have multiple employees.

### 2. How does your system generate a roster and check the rules?

My system uses fixed rules, not AI. First, it marks leaves, comp-offs, holidays and non-working days. Then it assigns weekly offs while trying to keep enough people available for every process. It also tries to follow preferred off days and the 6-day working limit. After that, it assigns employees to cover the processes. A separate checker finds problems and shows the reason and possible solution.

### 3. How did you handle brands with one employee and brands with multiple employees?

I used the same assignment system for both. If a brand has only one employee, that person can handle all its processes. If there are more employees, the work can be shared between them. If the main employees are not available, the system checks for a backup. One backup can cover only one process in a day.

### 4. What happens if the only employee of a brand is unavailable on a working day?

First, the system checks if a backup is available. If no backup is available, it shows a must-fix problem and tells which processes are not covered and why. It also suggests other employees who may be able to cover them. The manager makes the final decision.

### 5. How does your system handle conflicts or not enough employees?

The system gives more importance to process coverage and the 6-day working limit than employee preferences. It shows problems in three levels:

- **Must-fix:** Not enough employees, no weekly off or working more than 6 days in a row.
- **Warning:** One backup is the only available cover for two or more processes.
- **Preference:** The employee does not get their preferred weekly off.

The system shows coverage gaps instead of hiding them.

### 6. What is automatic and what is manual in your system?

The system automatically creates the roster, checks coverage, finds problems and suggests backup employees. The manager handles leave approvals, manual changes, selecting backup employees and final approval and publishing.

### 7. What would you change if the team and number of brands doubled?

I would improve database performance by adding indexes where needed. I would also add pagination and filters to handle large lists. Roster generation could run in the background so managers do not have to wait. I would also add more backup employees and test the system with larger data.

### 8. What would you improve if you had one more week?

First, I would add automated tests for important rules like leave, weekly offs, backups, single-employee brands and the 6-day limit. Then I would make problems easier to understand and fix. I would also add a change history so managers can see what changes were made.

## 9. Conclusion

Building this project helped me understand how employee scheduling works and how to convert business rules into a working application.

I also learned about database relationships, frontend and backend development, roster generation and handling scheduling problems.

My aim was to build a system that reduces manual work and helps managers make better scheduling decisions.
