const express = require('express');
const fs = require('fs');
const path = require('path');

// Path to the JSON file that will store courses
const DATA_FILE = path.join(__dirname, 'courses.json');

const app = express();
app.use(express.json()); // parse JSON bodies

// Utility function to read courses from file (returns array)
function readCourses() {
  try {
    // If the file doesn't exist, return an empty array
    if (!fs.existsSync(DATA_FILE)) {
      return [];
    }

    // Check if file is readable
    try {
      fs.accessSync(DATA_FILE, fs.constants.R_OK);
    } catch (err) {
      if (err.code === 'EACCES') {
        throw new Error('Permission denied: Unable to read courses.json (check file permissions)');
      }
      throw err;
    }

    // Check if path is actually a file, not a directory
    const stats = fs.statSync(DATA_FILE);
    if (stats.isDirectory()) {
      throw new Error('courses.json is a directory, not a file');
    }

    const data = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(data || '[]');
  } catch (err) {
    // Provide specific error messages based on error type
    if (err.code === 'EACCES') {
      throw new Error('Permission denied: Cannot access courses.json');
    } else if (err instanceof SyntaxError) {
      throw new Error('courses.json is corrupted or contains invalid JSON');
    } else if (err.message) {
      throw err;
    }
    throw new Error('Unable to read data file: ' + err.message);
  }
}

// Utility function to write courses array to file
function writeCourses(courses) {
  try {
    // Check if the directory is writable before attempting to write
    const dir = path.dirname(DATA_FILE);
    try {
      fs.accessSync(dir, fs.constants.W_OK);
    } catch (err) {
      if (err.code === 'EACCES') {
        throw new Error('Permission denied: Unable to write to directory (check write permissions)');
      }
      throw err;
    }

    // Attempt to write the file
    fs.writeFileSync(DATA_FILE, JSON.stringify(courses, null, 2));
  } catch (err) {
    // Provide specific error messages based on error type
    if (err.code === 'EACCES') {
      throw new Error('Permission denied: Cannot write to courses.json');
    } else if (err.code === 'ENOSPC') {
      throw new Error('Disk full: No space available to write courses.json');
    } else if (err.code === 'EISDIR') {
      throw new Error('courses.json is a directory, not a file');
    } else if (err.message) {
      throw err;
    }
    throw new Error('Unable to write data file: ' + err.message);
  }
}

// Check file accessibility on startup
function checkFileAccessibility() {
  try {
    // Try to read existing file or create empty one
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(DATA_FILE)) {
      // Verify read access
      fs.accessSync(DATA_FILE, fs.constants.R_OK);
      // Verify write access
      fs.accessSync(DATA_FILE, fs.constants.W_OK);
    } else {
      // Try to create the file with write access
      fs.writeFileSync(DATA_FILE, '[]');
    }

    console.log('✓ courses.json is accessible');
  } catch (err) {
    console.error('✗ Error accessing courses.json:', err.message);
    console.error('Please check file permissions or disk space');
    process.exit(1);
  }
}

// Validate a course object. If "id" is present it will be ignored for validation.
function validateCourse(course) {
  const { name, description, target_date, status } = course;
  const errors = [];

  if (!name) errors.push('"name" is required');
  if (!description) errors.push('"description" is required');
  if (!target_date) {
    errors.push('"target_date" is required');
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(target_date)) {
    errors.push('"target_date" must be in YYYY-MM-DD format');
  }

  const validStatuses = ['Not Started', 'In Progress', 'Completed'];
  if (!status) {
    errors.push('"status" is required');
  } else if (!validStatuses.includes(status)) {
    errors.push('"status" must be one of: ' + validStatuses.join(', '));
  }

  return errors;
}

// Auto-generate a new id based on existing courses
function getNextId(courses) {
  if (courses.length === 0) return 1;
  const maxId = courses.reduce((max, c) => (c.id > max ? c.id : max), 0);
  return maxId + 1;
}

// -----------------------------------------------------------------------------
// CRUD endpoints for /api/courses
// -----------------------------------------------------------------------------

// Create a new course
app.post('/api/courses', (req, res) => {
  try {
    const course = req.body;
    const validationErrors = validateCourse(course);
    if (validationErrors.length) {
      return res.status(400).json({ errors: validationErrors });
    }

    const courses = readCourses();
    const newCourse = {
      id: getNextId(courses),
      name: course.name,
      description: course.description,
      target_date: course.target_date,
      status: course.status,
      created_at: new Date().toISOString(),
    };
    courses.push(newCourse);
    writeCourses(courses);

    res.status(201).json(newCourse);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Get all courses
app.get('/api/courses', (req, res) => {
  try {
    const courses = readCourses();
    res.json(courses);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Get course statistics
app.get('/api/courses/stats', (req, res) => {
  try {
    const courses = readCourses();

    // Initialize stats object with counts for each status
    const stats = {
      total: courses.length,
      byStatus: {
        'Not Started': 0,
        'In Progress': 0,
        'Completed': 0,
      },
    };

    // Count courses by status
    courses.forEach((course) => {
      if (stats.byStatus[course.status] !== undefined) {
        stats.byStatus[course.status]++;
      }
    });

    res.json(stats);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Get a specific course by id
app.get('/api/courses/:id', (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const courses = readCourses();
    const course = courses.find((c) => c.id === id);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }
    res.json(course);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Update a course
app.put('/api/courses/:id', (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const updated = req.body;
    const validationErrors = validateCourse(updated);
    if (validationErrors.length) {
      return res.status(400).json({ errors: validationErrors });
    }

    const courses = readCourses();
    const index = courses.findIndex((c) => c.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Course not found' });
    }

    courses[index] = {
      ...courses[index],
      name: updated.name,
      description: updated.description,
      target_date: updated.target_date,
      status: updated.status,
      // keep original created_at and id
    };
    writeCourses(courses);

    res.json(courses[index]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Delete a course
app.delete('/api/courses/:id', (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    let courses = readCourses();
    const index = courses.findIndex((c) => c.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Course not found' });
    }
    const deleted = courses.splice(index, 1)[0];
    writeCourses(courses);
    res.json({ message: 'Deleted', course: deleted });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Start server on port 3000
const PORT = process.env.PORT || 3000;

// Check file accessibility before starting the server
checkFileAccessibility();

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
