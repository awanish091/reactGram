/*
--------------------------------------------------------------------------
README: Node.js/Express Instagram-like Backend (Single File Version)
--------------------------------------------------------------------------

This project provides the backend structure for a social media application
with features similar to Instagram, consolidated into a SINGLE file.

**Important Note:** While this demonstrates putting everything in one file,
it is generally NOT recommended for real-world applications of this
complexity. A modular structure (separate files for models, routes,
controllers, middleware) is highly preferred for maintainability,
scalability, and organization.

Features Included (Basic Implementation):
- User Registration/Login (JWT Authentication)
- Post Creation (Text, Image Upload Placeholder)
- Like/Unlike Posts
- Commenting on Posts
- Follow/Unfollow Users
- Basic Real-time Setup for Chat & Call Signaling (Socket.IO)

--------------------------------------------------------------------------
SETUP & RUNNING:
--------------------------------------------------------------------------
1.  **Install Dependencies:**
    ```bash
    npm install express mongoose bcryptjs jsonwebtoken dotenv cors socket.io multer express-async-handler colors nodemon
    ```
2.  **Environment Variables:**
    Create a `.env` file in the same directory as this `server.js` file
    and add the following variables:
    ```
    NODE_ENV=development
    PORT=5000
    MONGO_URI=your_mongodb_connection_string # Replace with your MongoDB Atlas or local URI
    JWT_SECRET=your_very_strong_jwt_secret   # Replace with a strong secret key
    JWT_EXPIRE=30d                           # JWT expiration time
    ```
3.  **Create Uploads Directory:**
    Manually create an `uploads` directory in the same location as `server.js`,
    or the image upload functionality will fail.
    ```bash
    mkdir uploads
    ```
4.  **Run the Server:**
    ```bash
    npm run dev   # Runs the server using nodemon (if installed globally or added to package.json scripts)
    ```
    or
    ```bash
    node server.js # Runs the server directly
    ```
5.  **API Access:**
    The API will be available at `http://localhost:5000` (or your configured port).
    Use tools like Postman or Insomnia to test the endpoints.

--------------------------------------------------------------------------
PACKAGE.JSON (Example):
--------------------------------------------------------------------------
{
  "name": "instagram-clone-backend-single-file",
  "version": "1.0.0",
  "description": "Backend API for an Instagram-like application (Single File)",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js"
  },
  "keywords": ["node", "express", "mongodb", "social-media", "instagram"],
  "author": "Your Name",
  "license": "ISC",
  "dependencies": {
    "bcryptjs": "^2.4.3",
    "colors": "^1.4.0",
    "cors": "^2.8.5",
    "dotenv": "^16.0.3",
    "express": "^4.18.2",
    "express-async-handler": "^1.2.0",
    "jsonwebtoken": "^9.0.0",
    "mongoose": "^7.0.3",
    "multer": "^1.4.5-lts.1",
    "socket.io": "^4.6.1"
  },
  "devDependencies": {
    "nodemon": "^2.0.22"
  }
}

--------------------------------------------------------------------------
TECHNOLOGIES USED:
--------------------------------------------------------------------------
- Node.js, Express, MongoDB, Mongoose, JWT, bcryptjs, Socket.IO, Multer, dotenv
*/

// --------------------------------------------------------------------------
// Dependencies
// --------------------------------------------------------------------------
const path = require("path");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const colors = require("colors");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const multer = require("multer");
const asyncHandler = require("express-async-handler"); // For cleaner async route handling

// --------------------------------------------------------------------------
// Load Environment Variables
// --------------------------------------------------------------------------
dotenv.config(); // Load variables from .env file

// --------------------------------------------------------------------------
// Database Connection
// --------------------------------------------------------------------------
const connectDB = async () => {
  try {
    if (!process.env.MONGO_URI) {
      console.error(
        "Error: MONGO_URI is not defined in environment variables.".red.bold
      );
      process.exit(1);
    }
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      // Mongoose 6 doesn't need useCreateIndex or useFindAndModify
    });
    console.log(`MongoDB Connected: ${conn.connection.host}`.cyan.underline);
  } catch (error) {
    console.error(`Error connecting to MongoDB: ${error.message}`.red.bold);
    process.exit(1); // Exit process with failure
  }
};

connectDB(); // Connect to the database on startup

// --------------------------------------------------------------------------
// Mongoose Models (Schemas)
// --------------------------------------------------------------------------

// --- User Schema ---
const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: [true, "Please add a username"],
    unique: true,
    trim: true,
  },
  email: {
    type: String,
    required: [true, "Please add an email"],
    unique: true,
    match: [
      // Basic email format validation
      /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
      "Please add a valid email",
    ],
  },
  password: {
    type: String,
    required: [true, "Please add a password"],
    minlength: 6,
    select: false, // Do not return password by default
  },
  profilePicture: {
    type: String,
    default: "/uploads/default-avatar.png", // Provide a default image path
  },
  bio: {
    type: String,
    maxlength: 150,
    default: "",
  },
  followers: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  ],
  following: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  ],
  posts: [
    {
      // Optional: Keep track of user's posts
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
    },
  ],
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// --- Password Hashing Middleware (pre-save hook) ---
userSchema.pre("save", async function (next) {
  // Only run this function if password was actually modified
  if (!this.isModified("password")) {
    return next();
  }
  // Hash the password with cost of 10
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// --- Method to compare entered password with hashed password ---
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// --- Method to generate JWT ---
// Note: Moved generateToken function outside the schema for better organization within the single file
const generateToken = (id) => {
  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET not defined. Cannot generate token.".red.bold);
    throw new Error("Server configuration error."); // Throw error to be caught by error handler
  }
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || "30d", // Default to 30 days if not set
  });
};

const User = mongoose.model("User", userSchema);

// --- Post Schema ---
const postSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "User", // Reference to the User model
  },
  caption: {
    type: String,
    trim: true,
    maxlength: 2200, // Instagram caption limit
  },
  imageUrl: {
    type: String, // Path to the uploaded image
  },
  likes: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  ],
  comments: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment", // Reference Comment model
    },
  ],
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const Post = mongoose.model("Post", postSchema);

// --- Comment Schema ---
const commentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "User",
  },
  post: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Post",
  },
  text: {
    type: String,
    required: [true, "Comment text cannot be empty"],
    trim: true,
    maxlength: 500,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const Comment = mongoose.model("Comment", commentSchema);

// --- Message Schema (for Chat) ---
const messageSchema = mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    content: { type: String, trim: true },
    chat: { type: mongoose.Schema.Types.ObjectId, ref: "Chat" }, // Reference to a Chat model (if you create one)
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

const Message = mongoose.model("Message", messageSchema);

// --- (Optional) Chat Schema ---
// You might want a dedicated Chat model, especially for group chats
const chatSchema = mongoose.Schema(
  {
    chatName: { type: String, trim: true },
    isGroupChat: { type: Boolean, default: false },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    latestMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
    },
    groupAdmin: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const Chat = mongoose.model("Chat", chatSchema);

// --------------------------------------------------------------------------
// Middleware
// --------------------------------------------------------------------------

// --- Authentication Middleware (Protect Routes) ---
const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    try {
      // Get token from header
      token = req.headers.authorization.split(" ")[1];

      // Verify token
      if (!process.env.JWT_SECRET) {
        console.error("JWT_SECRET not defined. Cannot verify token.".red.bold);
        res.status(500);
        throw new Error("Server configuration error");
      }
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Get user from the token (excluding password)
      req.user = await User.findById(decoded.id).select("-password");

      if (!req.user) {
        res.status(401);
        throw new Error("Not authorized, user not found");
      }

      next(); // Proceed to the next middleware/route handler
    } catch (error) {
      console.error(`Auth Error: ${error.message}`.red);
      res.status(401); // Unauthorized
      // Provide a more specific error message based on the JWT error type
      if (error.name === "JsonWebTokenError") {
        throw new Error("Not authorized, token failed");
      } else if (error.name === "TokenExpiredError") {
        throw new Error("Not authorized, token expired");
      } else {
        throw new Error("Not authorized, token failed");
      }
    }
  }

  if (!token) {
    res.status(401);
    throw new Error("Not authorized, no token");
  }
});

// --- Error Handling Middleware ---
const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error); // Pass error to the next error handler
};

const errorHandler = (err, req, res, next) => {
  // Sometimes errors come with a status code, otherwise default to 500
  const statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  res.status(statusCode);
  res.json({
    message: err.message,
    // Provide stack trace only in development mode for security
    stack: process.env.NODE_ENV === "production" ? null : err.stack,
  });
};

// --- File Upload Middleware (using Multer) ---
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/"); // Ensure 'uploads/' directory exists
  },
  filename: function (req, file, cb) {
    // Create a unique filename: fieldname-timestamp.extension
    cb(
      null,
      `${file.fieldname}-${Date.now()}${path.extname(file.originalname)}`
    );
  },
});

// --- File Filter (Accept only images) ---
function checkFileType(file, cb) {
  // Allowed extensions
  const filetypes = /jpeg|jpg|png|gif/;
  // Check extension
  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  // Check mime type
  const mimetype = filetypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error("Images Only! (jpeg, jpg, png, gif)"), false); // Pass error to multer
  }
}

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // Limit file size (e.g., 5MB)
  fileFilter: function (req, file, cb) {
    checkFileType(file, cb);
  },
}).single("image"); // Expect a single file with the field name 'image'

// Middleware to handle Multer errors specifically
const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    // A Multer error occurred when uploading.
    console.error(`Multer Error: ${err.message}`.red);
    res.status(400).json({ message: `File Upload Error: ${err.message}` });
  } else if (err) {
    // An unknown error occurred when uploading.
    console.error(`Upload Error: ${err.message}`.red);
    res.status(400).json({ message: err.message || "File Upload Failed" }); // Use error message from checkFileType
  } else {
    // Everything went fine.
    next();
  }
};

// --------------------------------------------------------------------------
// Initialize Express App
// --------------------------------------------------------------------------
const app = express();

// --------------------------------------------------------------------------
// Core Middleware
// --------------------------------------------------------------------------
app.use(cors()); // Enable CORS
app.use(express.json()); // Parse JSON bodies
app.use(express.urlencoded({ extended: true })); // Parse URL-encoded bodies

// --------------------------------------------------------------------------
// API Routes and Controllers (Inline)
// --------------------------------------------------------------------------

// --- Base API Route ---
app.get("/api", (req, res) => {
  res.send("API is running...");
});

// --- Authentication Routes ---
const authRouter = express.Router();

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { username, email, password, bio } = req.body;

    // Basic validation
    if (!username || !email || !password) {
      res.status(400); // Bad Request
      throw new Error("Please provide username, email, and password");
    }

    // Check if user already exists (by email or username)
    const userExists = await User.findOne({ $or: [{ email }, { username }] });
    if (userExists) {
      res.status(400);
      throw new Error("User already exists with that email or username");
    }

    // Create user
    const user = await User.create({
      username,
      email,
      password, // Hashing happens via the pre-save hook in the model
      bio,
    });

    if (user) {
      res.status(201).json({
        // 201 Created
        _id: user._id,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        bio: user.bio,
        followers: user.followers,
        following: user.following,
        token: generateToken(user._id), // Send token upon successful registration
      });
    } else {
      res.status(400);
      throw new Error("Invalid user data");
    }
  })
);

// @desc    Authenticate user & get token (Login)
// @route   POST /api/auth/login
// @access  Public
authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { emailOrUsername, password } = req.body;

    // Basic validation
    if (!emailOrUsername || !password) {
      res.status(400);
      throw new Error("Please provide email/username and password");
    }

    // Check for user by email or username
    const user = await User.findOne({
      $or: [{ email: emailOrUsername }, { username: emailOrUsername }],
    }).select("+password"); // Explicitly select password for comparison

    if (user && (await user.matchPassword(password))) {
      // Password matches
      res.json({
        _id: user._id,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        bio: user.bio,
        followers: user.followers,
        following: user.following,
        token: generateToken(user._id),
      });
    } else {
      // User not found or password doesn't match
      res.status(401); // Unauthorized
      throw new Error("Invalid credentials");
    }
  })
);

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
authRouter.get(
  "/me",
  protect,
  asyncHandler(async (req, res) => {
    // req.user is attached by the 'protect' middleware
    // We fetch it again to ensure we have the latest data (optional but good practice)
    const user = await User.findById(req.user._id).select("-password"); // Exclude password

    if (user) {
      res.json({
        _id: user._id,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        bio: user.bio,
        followers: user.followers,
        following: user.following,
        posts: user.posts, // Send posts if populated
        createdAt: user.createdAt,
      });
    } else {
      res.status(404);
      throw new Error("User not found");
    }
  })
);

app.use("/api/auth", authRouter); // Mount Auth routes

// --- User Routes ---
const userRouter = express.Router();

// @desc    Get user profile by username
// @route   GET /api/users/:username
// @access  Public (or Private if you want only logged-in users to see profiles)
userRouter.get(
  "/:username",
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ username: req.params.username })
      .select("-password") // Exclude password
      .populate("posts", "id imageUrl caption createdAt") // Populate user's posts
      .populate("followers", "id username profilePicture") // Populate followers
      .populate("following", "id username profilePicture"); // Populate following

    if (user) {
      res.json({
        _id: user._id,
        username: user.username,
        profilePicture: user.profilePicture,
        bio: user.bio,
        followersCount: user.followers.length,
        followingCount: user.following.length,
        postsCount: user.posts.length,
        followers: user.followers,
        following: user.following,
        posts: user.posts,
        createdAt: user.createdAt,
      });
    } else {
      res.status(404);
      throw new Error("User not found");
    }
  })
);

// @desc    Follow a user
// @route   PUT /api/users/:id/follow
// @access  Private
userRouter.put(
  "/:id/follow",
  protect,
  asyncHandler(async (req, res) => {
    const userToFollow = await User.findById(req.params.id);
    const currentUser = await User.findById(req.user._id); // User performing the action

    if (!userToFollow || !currentUser) {
      res.status(404);
      throw new Error("User not found");
    }

    // Prevent following self
    if (currentUser._id.equals(userToFollow._id)) {
      res.status(400);
      throw new Error("You cannot follow yourself");
    }

    // Check if already following
    const isFollowing = currentUser.following.some((id) =>
      id.equals(userToFollow._id)
    );

    if (isFollowing) {
      res.status(400);
      throw new Error("You are already following this user");
    } else {
      // Add to current user's following list
      currentUser.following.push(userToFollow._id);
      // Add to the target user's followers list
      userToFollow.followers.push(currentUser._id);

      await currentUser.save();
      await userToFollow.save();

      res.json({ message: `Successfully followed ${userToFollow.username}` });
      // TODO: Add notification logic here later
    }
  })
);

// @desc    Unfollow a user
// @route   PUT /api/users/:id/unfollow
// @access  Private
userRouter.put(
  "/:id/unfollow",
  protect,
  asyncHandler(async (req, res) => {
    const userToUnfollow = await User.findById(req.params.id);
    const currentUser = await User.findById(req.user._id);

    if (!userToUnfollow || !currentUser) {
      res.status(404);
      throw new Error("User not found");
    }

    // Prevent unfollowing self (though logically shouldn't happen if follow logic is correct)
    if (currentUser._id.equals(userToUnfollow._id)) {
      res.status(400);
      throw new Error("You cannot unfollow yourself");
    }

    // Check if currently following
    const isFollowing = currentUser.following.some((id) =>
      id.equals(userToUnfollow._id)
    );

    if (!isFollowing) {
      res.status(400);
      throw new Error("You are not following this user");
    } else {
      // Remove from current user's following list
      currentUser.following = currentUser.following.filter(
        (id) => !id.equals(userToUnfollow._id)
      );
      // Remove from the target user's followers list
      userToUnfollow.followers = userToUnfollow.followers.filter(
        (id) => !id.equals(currentUser._id)
      );

      await currentUser.save();
      await userToUnfollow.save();

      res.json({
        message: `Successfully unfollowed ${userToUnfollow.username}`,
      });
    }
  })
);

// @desc    Search users by username
// @route   GET /api/users/search/:query
// @access  Private (usually)
userRouter.get(
  "/search/:query",
  protect,
  asyncHandler(async (req, res) => {
    const query = req.params.query;
    if (!query) {
      return res.json([]); // Return empty array if no query
    }

    // Case-insensitive search for username containing the query string
    const users = await User.find({
      username: { $regex: query, $options: "i" }, // 'i' for case-insensitive
    }).select("username profilePicture _id"); // Select only needed fields

    res.json(users);
  })
);

app.use("/api/users", userRouter); // Mount User routes

// --- Post Routes ---
const postRouter = express.Router();

// @desc    Create a new post
// @route   POST /api/posts
// @access  Private
postRouter.post("/", protect, (req, res, next) => {
  // Use Multer middleware first to handle potential upload
  upload(req, res, (err) => {
    // Now use the custom error handler for Multer issues
    handleUploadError(err, req, res, async () => {
      // If upload is successful (or no file was provided), proceed
      try {
        const { caption } = req.body;
        const userId = req.user._id; // From 'protect' middleware

        // Check if caption or image exists
        if (!caption && !req.file) {
          res.status(400);
          throw new Error("Post must have either a caption or an image.");
        }

        const postData = {
          user: userId,
          caption: caption || "", // Use empty string if no caption
        };

        // If an image was uploaded, add its path to postData
        if (req.file) {
          // Store the relative path accessible via the static route
          postData.imageUrl = `/uploads/${req.file.filename}`;
        }

        const post = await Post.create(postData);

        // Optionally: Add post ID to the user's posts array
        await User.findByIdAndUpdate(userId, { $push: { posts: post._id } });

        // Populate user details before sending response
        const populatedPost = await Post.findById(post._id).populate(
          "user",
          "username profilePicture"
        );

        res.status(201).json(populatedPost);
      } catch (error) {
        // Pass errors to the main error handler
        next(error);
      }
    });
  });
});

// @desc    Get feed posts (posts from users the current user follows)
// @route   GET /api/posts/feed
// @access  Private
postRouter.get(
  "/feed",
  protect,
  asyncHandler(async (req, res) => {
    const currentUser = await User.findById(req.user._id);
    if (!currentUser) {
      res.status(404);
      throw new Error("User not found");
    }

    // Get IDs of users the current user is following
    const followingIds = currentUser.following;
    // Also include the user's own posts in the feed
    followingIds.push(currentUser._id);

    // Find posts where the 'user' field is in the followingIds array
    const feedPosts = await Post.find({ user: { $in: followingIds } })
      .populate("user", "username profilePicture") // Populate user info
      .populate({
        // Populate comments and their users
        path: "comments",
        populate: {
          path: "user",
          select: "username profilePicture",
        },
        options: { sort: { createdAt: -1 } }, // Sort comments newest first
      })
      .sort({ createdAt: -1 }); // Sort posts newest first

    res.json(feedPosts);
  })
);

// @desc    Get a single post by ID
// @route   GET /api/posts/:id
// @access  Public (or Private)
postRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id)
      .populate("user", "username profilePicture")
      .populate({
        path: "comments",
        populate: { path: "user", select: "username profilePicture" },
        options: { sort: { createdAt: -1 } },
      });

    if (post) {
      res.json(post);
    } else {
      res.status(404);
      throw new Error("Post not found");
    }
  })
);

// @desc    Like a post
// @route   PUT /api/posts/:id/like
// @access  Private
postRouter.put(
  "/:id/like",
  protect,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);
    const userId = req.user._id;

    if (!post) {
      res.status(404);
      throw new Error("Post not found");
    }

    // Check if already liked
    const isLiked = post.likes.some((id) => id.equals(userId));

    if (isLiked) {
      // Unlike the post
      post.likes = post.likes.filter((id) => !id.equals(userId));
      await post.save();
      res.json({ message: "Post unliked", likes: post.likes });
    } else {
      // Like the post
      post.likes.push(userId);
      await post.save();
      res.json({ message: "Post liked", likes: post.likes });
      // TODO: Add notification logic here
    }
  })
);

// @desc    Comment on a post
// @route   POST /api/posts/:id/comments
// @access  Private
postRouter.post(
  "/:id/comments",
  protect,
  asyncHandler(async (req, res) => {
    const { text } = req.body;
    const postId = req.params.id;
    const userId = req.user._id;

    if (!text || text.trim() === "") {
      res.status(400);
      throw new Error("Comment text cannot be empty");
    }

    const post = await Post.findById(postId);

    if (!post) {
      res.status(404);
      throw new Error("Post not found");
    }

    const comment = await Comment.create({
      user: userId,
      post: postId,
      text: text,
    });

    // Add comment reference to the post's comments array
    post.comments.push(comment._id);
    await post.save();

    // Populate the user details for the created comment before sending back
    const populatedComment = await Comment.findById(comment._id).populate(
      "user",
      "username profilePicture"
    );

    res.status(201).json(populatedComment);
    // TODO: Add notification logic here
  })
);

// @desc    Delete a post
// @route   DELETE /api/posts/:id
// @access  Private (only post owner)
postRouter.delete(
  "/:id",
  protect,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);

    if (!post) {
      res.status(404);
      throw new Error("Post not found");
    }

    // Check if the logged-in user is the owner of the post
    if (!post.user.equals(req.user._id)) {
      res.status(401); // Unauthorized
      throw new Error("User not authorized to delete this post");
    }

    // --- Delete associated data ---
    // 1. Delete comments associated with the post
    await Comment.deleteMany({ post: post._id });

    // 2. Remove post reference from the user's posts array (optional but good practice)
    await User.findByIdAndUpdate(post.user, { $pull: { posts: post._id } });

    // 3. TODO: Delete the image file from the 'uploads' folder or cloud storage
    //    Requires 'fs' module for local files:
    //    const fs = require('fs');
    //    if (post.imageUrl && fs.existsSync(path.join(__dirname, post.imageUrl))) {
    //        fs.unlinkSync(path.join(__dirname, post.imageUrl));
    //    }

    // 4. Delete the post document itself
    await post.deleteOne(); // Use deleteOne() on the document instance

    res.json({ message: "Post removed successfully" });
  })
);

app.use("/api/posts", postRouter); // Mount Post routes

// --------------------------------------------------------------------------
// Serve Uploaded Files Statically
// --------------------------------------------------------------------------
// Makes files in 'uploads' accessible via URL (e.g., /uploads/image.png)
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// --------------------------------------------------------------------------
// Error Handling Middleware (Must be last after routes)
// --------------------------------------------------------------------------
app.use(notFound);
app.use(errorHandler);

// --------------------------------------------------------------------------
// HTTP Server and Socket.IO Setup
// --------------------------------------------------------------------------
const server = http.createServer(app);
const io = new Server(server, {
  pingTimeout: 60000,
  cors: {
    origin: "*", // Adjust for production (e.g., your frontend URL)
  },
});

// --- Socket.IO Connection Handling ---
io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`.cyan.underline);

  // --- User Setup (Join own room) ---
  socket.on("setup", (userData) => {
    if (!userData || !userData._id) {
      console.error("Invalid user data for setup:".red, userData);
      socket.emit("setup_error", { message: "Invalid user data provided." });
      return;
    }
    socket.join(userData._id);
    console.log(`User ${userData._id} joined room: ${userData._id}`.blue);
    socket.emit("connected");
  });

  // --- Join Chat Room ---
  socket.on("join chat", (room) => {
    socket.join(room); // Room could be a chat ID
    console.log(`User ${socket.id} joined chat room: ${room}`.blue);
  });

  // --- Typing Indicators ---
  socket.on("typing", (room) => socket.in(room).emit("typing", room)); // Send room back
  socket.on("stop typing", (room) => socket.in(room).emit("stop typing", room)); // Send room back

  // --- New Message ---
  socket.on("new message", async (newMessageReceived) => {
    console.log("New message received: ".blue /*newMessageReceived.content*/); // Avoid logging full content in prod
    if (
      !newMessageReceived ||
      !newMessageReceived.chat ||
      !newMessageReceived.chat._id ||
      !newMessageReceived.sender ||
      !newMessageReceived.sender._id
    ) {
      console.error("Invalid message format:".red, newMessageReceived);
      return;
    }

    // --- Persist message to DB ---
    // Ideally, you'd also create/update the Chat document here
    try {
      var message = await Message.create({
        sender: newMessageReceived.sender._id,
        content: newMessageReceived.content,
        chat: newMessageReceived.chat._id,
        // readBy: [newMessageReceived.sender._id] // Sender has implicitly read it
      });

      // Populate sender and chat details for emission
      message = await message.populate("sender", "username profilePicture");
      message = await message.populate({
        path: "chat",
        populate: {
          path: "participants",
          select: "username profilePicture email _id",
        }, // Populate participants within chat
      });
      // Update latest message in the chat
      await Chat.findByIdAndUpdate(newMessageReceived.chat._id, {
        latestMessage: message,
      });

      console.log("Message saved and populated:".green /*message*/);

      // --- Emit message to relevant users ---
      if (!message.chat.participants) {
        console.error(
          "Chat participants not found after populating message".red
        );
        return;
      }

      message.chat.participants.forEach((user) => {
        if (!user || !user._id) {
          console.warn(
            `Skipping participant with invalid ID in chat ${message.chat._id}`
              .yellow
          );
          return;
        }
        // Don't send to self
        if (user._id.equals(newMessageReceived.sender._id)) return;

        // Emit to the specific user's room (identified by their user ID)
        console.log(`Emitting message to user room: ${user._id}`.magenta);
        io.to(user._id.toString()).emit("message received", message); // Use io.to for specific rooms
      });
    } catch (error) {
      console.error(`Error handling new message: ${error.message}`.red);
      // Optionally emit an error back to the sender
      socket.emit("message_error", {
        message: "Failed to send or save message.",
      });
    }
  });

  // --- Video/Voice Call Signaling (Placeholders) ---
  socket.on("call-user", (data) => {
    if (!data || !data.to || !data.offer)
      return console.error("Invalid call-user data".red);
    console.log(`Call attempt from ${socket.id} to user ${data.to}`.yellow);
    io.to(data.to).emit("call-made", {
      // Use io.to to emit to specific user room
      offer: data.offer,
      socket: socket.id, // Caller's socket ID
    });
  });

  socket.on("make-answer", (data) => {
    if (!data || !data.to || !data.answer)
      return console.error("Invalid make-answer data".red);
    console.log(`Answer made by ${socket.id} to socket ${data.to}`.yellow);
    io.to(data.to).emit("answer-made", {
      // Use io.to to emit to specific socket ID
      answer: data.answer,
      socket: socket.id, // Responder's socket ID
    });
  });

  socket.on("ice-candidate", (data) => {
    if (!data || !data.to || !data.candidate)
      return console.error("Invalid ice-candidate data".red);
    // console.log(`ICE candidate from ${socket.id} to socket ${data.to}`.yellow); // Can be very verbose
    io.to(data.to).emit("ice-candidate", {
      // Use io.to
      candidate: data.candidate,
      socket: socket.id,
    });
  });

  socket.on("reject-call", (data) => {
    if (!data || !data.to) return console.error("Invalid reject-call data".red);
    console.log(`Call rejected by ${socket.id} to socket ${data.to}`.red);
    io.to(data.to).emit("call-rejected", {
      // Use io.to
      socket: socket.id,
    });
  });

  socket.on("hang-up", (data) => {
    if (!data || !data.to) return console.error("Invalid hang-up data".red);
    console.log(`Call hung up by ${socket.id} to socket ${data.to}`.red);
    // Notify the other user that the call has ended
    io.to(data.to).emit("call-ended", {
      socket: socket.id,
    });
  });

  // --- Disconnect ---
  socket.on("disconnect", () => {
    console.log(`Socket disconnected: ${socket.id}`.red);
    // Potential cleanup: remove user from active call lists, etc.
  });
});

// --------------------------------------------------------------------------
// Start Server
// --------------------------------------------------------------------------
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(
    `Server running in ${process.env.NODE_ENV} mode on port ${PORT}`.yellow.bold
  );
});

// --------------------------------------------------------------------------
// Handle Unhandled Promise Rejections
// --------------------------------------------------------------------------
process.on("unhandledRejection", (err, promise) => {
  console.error(`Unhandled Rejection: ${err.message}`.red.bold);
  // Close server & exit process
  server.close(() => process.exit(1));
});
