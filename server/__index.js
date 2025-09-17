// Complete Instagram Backend (Node.js/Express/MongoDB/Socket.IO)

// --- Dependencies ---
const express = require("express");
const bodyParser = require("body-parser");
const multer = require("multer"); // For handling file uploads (images)
const mongoose = require("mongoose"); // MongoDB ORM
const bcrypt = require("bcryptjs"); // For password hashing
const jwt = require("jsonwebtoken"); // For authentication tokens
const http = require("http"); // Built-in Node.js module for HTTP server
const socketIo = require("socket.io"); // For real-time features (chat)
const path = require("path"); // Built-in Node.js module for path manipulation
const fs = require("fs"); // Built-in Node.js module for file system operations
const cors = require("cors"); // Import the cors package

// --- Express App Setup ---
const app = express();
const server = http.createServer(app); // Create HTTP server for Socket.IO
const io = socketIo(server, {
  cors: {
    // Configure CORS for Socket.IO
    origin: "http://localhost:5173", // Allow requests from your frontend origin
    methods: ["GET", "POST"],
  },
});
const port = 3000;
const JWT_SECRET = process.env.JWT_SECRET || "your_jwt_secret_key"; // Replace with a strong secret key in production

// Middleware
app.use(cors()); // Use the cors middleware to allow all origins (for simplicity in development)
// For production, you should configure this to allow only your frontend's origin:
// app.use(cors({ origin: 'http://localhost:5173' }));

app.use(bodyParser.json()); // To parse JSON request bodies
app.use(bodyParser.urlencoded({ extended: true })); // To parse URL-encoded request bodies

// Serve uploaded images statically
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// --- Database Connection (MongoDB) ---
mongoose
  .connect("mongodb://localhost:27017/instagram_db", {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  })
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection error:", err));

// --- Mongoose Schemas (Data Models) ---

// User Schema
const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  followers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  following: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  friends: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], // For friend system
  createdAt: { type: Date, default: Date.now },
});

// Hash password before saving
UserSchema.pre("save", async function (next) {
  if (this.isModified("password")) {
    this.password = await bcrypt.hash(this.password, 10);
  }
  next();
});

const User = mongoose.model("User", UserSchema);

// Post Schema
const PostSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  content: { type: String },
  imageUrl: { type: String },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  comments: [{ type: mongoose.Schema.Types.ObjectId, ref: "Comment" }],
  createdAt: { type: Date, default: Date.now },
});

const Post = mongoose.model("Post", PostSchema);

// Comment Schema
const CommentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  post: { type: mongoose.Schema.Types.ObjectId, ref: "Post", required: true },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

const Comment = mongoose.model("Comment", CommentSchema);

// Message Schema (for Chat)
const MessageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  receiver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

const Message = mongoose.model("Message", MessageSchema);

// --- Authentication Middleware ---
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1]; // Bearer TOKEN

  if (token == null) return res.sendStatus(401); // If there's no token

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403); // If token is invalid
    req.user = user; // Attach user information to the request
    next();
  });
};

// --- File Upload Setup (Multer) ---
// Create 'uploads' directory if it doesn't exist
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/"); // Directory to save uploaded files
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname); // Unique filename
  },
});
const upload = multer({ storage: storage });

// --- API Routes ---

// User Registration
app.post("/api/register", async (req, res) => {
  try {
    const { username, email, password } = req.body;

    // Validate input
    if (!username || !email || !password) {
      return res.status(400).send({ message: "All fields are required" });
    }

    // Check if username or email already exists
    const existingUser = await User.findOne({ $or: [{ username }, { email }] });
    if (existingUser) {
      return res
        .status(409)
        .send({ message: "Username or email already exists" });
    }

    // Create new user
    const newUser = new User({ username, email, password });
    await newUser.save();

    // Generate JWT token
    const token = jwt.sign(
      { id: newUser._id, username: newUser.username },
      JWT_SECRET
    );

    res.status(201).send({ message: "User registered successfully", token });
  } catch (error) {
    console.error("Registration error:", error);
    res
      .status(500)
      .send({ message: "Error registering user", error: error.message });
  }
});

// User Login
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    // Find user by username
    const user = await User.findOne({ username });
    if (!user) {
      return res.status(400).send({ message: "Invalid username or password" });
    }

    // Compare password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).send({ message: "Invalid username or password" });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, username: user.username },
      JWT_SECRET
    );

    res.status(200).send({ message: "Login successful", token });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).send({ message: "Error logging in", error: error.message });
  }
});

// Get all users (for chat/following list)
app.get("/api/users", authenticateToken, async (req, res) => {
  try {
    const users = await User.find().select("_id username"); // Select only necessary fields
    res.status(200).send({ users });
  } catch (error) {
    console.error("Fetch users error:", error);
    res
      .status(500)
      .send({ message: "Error fetching users", error: error.message });
  }
});

// --- Post Management ---

// Create Post (with optional image)
app.post(
  "/api/posts",
  authenticateToken,
  upload.single("image"),
  async (req, res) => {
    try {
      const { content } = req.body;
      const userId = req.user.id; // Get user ID from authenticated token
      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null; // Get image URL if uploaded

      // Create new post
      const newPost = new Post({
        user: userId,
        content: content,
        imageUrl: imageUrl,
      });
      await newPost.save();

      // Populate user details in the response
      const populatedPost = await Post.findById(newPost._id).populate(
        "user",
        "username"
      );

      res
        .status(201)
        .send({ message: "Post created successfully", post: populatedPost });
    } catch (error) {
      console.error("Create post error:", error);
      res
        .status(500)
        .send({ message: "Error creating post", error: error.message });
    }
  }
);

// Get Posts (Feed)
app.get("/api/posts", authenticateToken, async (req, res) => {
  try {
    // For a real feed, you'd fetch posts from followed users.
    // This example fetches all posts for simplicity.
    const posts = await Post.find()
      .populate("user", "username") // Populate user details
      .populate({
        path: "comments",
        populate: { path: "user", select: "username" }, // Populate user in comments
      })
      .sort({ createdAt: -1 }); // Sort by newest first

    res.status(200).send({ posts });
  } catch (error) {
    console.error("Get posts error:", error);
    res
      .status(500)
      .send({ message: "Error fetching posts", error: error.message });
  }
});

// --- Interaction Features ---

// Like/Unlike Post
app.post("/api/posts/:postId/like", authenticateToken, async (req, res) => {
  try {
    const { postId } = req.params;
    const userId = req.user.id;

    const post = await Post.findById(postId);
    if (!post) {
      return res.status(404).send({ message: "Post not found" });
    }

    const userLiked = post.likes.includes(userId);

    if (userLiked) {
      // Unlike the post
      post.likes.pull(userId);
      await post.save();
      res.status(200).send({
        message: "Post unliked successfully",
        liked: false,
        likeCount: post.likes.length,
      });
    } else {
      // Like the post
      post.likes.push(userId);
      await post.save();
      res.status(200).send({
        message: "Post liked successfully",
        liked: true,
        likeCount: post.likes.length,
      });
    }
  } catch (error) {
    console.error("Like/Unlike post error:", error);
    res
      .status(500)
      .send({ message: "Error liking/unliking post", error: error.message });
  }
});

// Comment on Post
app.post("/api/posts/:postId/comment", authenticateToken, async (req, res) => {
  try {
    const { postId } = req.params;
    const { text } = req.body;
    const userId = req.user.id;

    if (!text) {
      return res.status(400).send({ message: "Comment text is required" });
    }

    const post = await Post.findById(postId);
    if (!post) {
      return res.status(404).send({ message: "Post not found" });
    }

    const newComment = new Comment({
      user: userId,
      post: postId,
      text: text,
    });
    await newComment.save();

    // Add comment to the post's comments array
    post.comments.push(newComment._id);
    await post.save();

    // Populate user details in the response comment
    const populatedComment = await Comment.findById(newComment._id).populate(
      "user",
      "username"
    );

    res.status(201).send({
      message: "Comment added successfully",
      comment: populatedComment,
    });
  } catch (error) {
    console.error("Comment on post error:", error);
    res
      .status(500)
      .send({ message: "Error adding comment", error: error.message });
  }
});

// --- Social Features ---

// Follow User
app.post("/api/users/:userId/follow", authenticateToken, async (req, res) => {
  try {
    const userToFollowId = req.params.userId;
    const currentUserId = req.user.id;

    if (userToFollowId === currentUserId) {
      return res.status(400).send({ message: "Cannot follow yourself" });
    }

    const userToFollow = await User.findById(userToFollowId);
    const currentUser = await User.findById(currentUserId);

    if (!userToFollow || !currentUser) {
      return res.status(404).send({ message: "User not found" });
    }

    // Check if already following
    if (currentUser.following.includes(userToFollowId)) {
      return res.status(400).send({ message: "Already following this user" });
    }

    // Add to following list of current user
    currentUser.following.push(userToFollowId);
    await currentUser.save();

    // Add to followers list of the user being followed
    userToFollow.followers.push(currentUserId);
    await userToFollow.save();

    res.status(200).send({ message: "User followed successfully" });
  } catch (error) {
    console.error("Follow user error:", error);
    res
      .status(500)
      .send({ message: "Error following user", error: error.message });
  }
});

// Unfollow User
app.post("/api/users/:userId/unfollow", authenticateToken, async (req, res) => {
  try {
    const userToUnfollowId = req.params.userId;
    const currentUserId = req.user.id;

    const userToUnfollow = await User.findById(userToUnfollowId);
    const currentUser = await User.findById(currentUserId);

    if (!userToUnfollow || !currentUser) {
      return res.status(404).send({ message: "User not found" });
    }

    // Check if currently following
    if (!currentUser.following.includes(userToUnfollowId)) {
      return res
        .status(400)
        .send({ message: "Not currently following this user" });
    }

    // Remove from following list of current user
    currentUser.following.pull(userToUnfollowId);
    await currentUser.save();

    // Remove from followers list of the user being unfollowed
    userToUnfollow.followers.pull(currentUserId);
    await userToUnfollow.save();

    res.status(200).send({ message: "User unfollowed successfully" });
  } catch (error) {
    console.error("Unfollow user error:", error);
    res
      .status(500)
      .send({ message: "Error unfollowing user", error: error.message });
  }
});

// Friend System (Basic - bidirectional follow)
// For a true friend system with requests, you'd need additional logic and potentially a 'FriendRequest' schema.
// This implementation treats a "friend" as a bidirectional follow.

// Add Friend (sends a follow request - requires more complex logic)
// For simplicity here, we'll just use the follow/unfollow endpoints for now.
// A real friend system would involve pending requests.

// Accept Friend Request (requires more complex logic)

// Remove Friend (unfollows both ways)
app.post(
  "/api/users/:userId/remove-friend",
  authenticateToken,
  async (req, res) => {
    try {
      const friendId = req.params.userId;
      const currentUserId = req.user.id;

      const friendUser = await User.findById(friendId);
      const currentUser = await User.findById(currentUserId);

      if (!friendUser || !currentUser) {
        return res.status(404).send({ message: "User not found" });
      }

      // Remove from following/followers lists for both users
      currentUser.following.pull(friendId);
      currentUser.friends.pull(friendId); // Remove from friends list
      await currentUser.save();

      friendUser.followers.pull(currentUserId);
      friendUser.friends.pull(currentUserId); // Remove from friends list
      await friendUser.save();

      res.status(200).send({ message: "Friend removed successfully" });
    } catch (error) {
      console.error("Remove friend error:", error);
      res
        .status(500)
        .send({ message: "Error removing friend", error: error.message });
    }
  }
);

// --- Real-time Chat System (Socket.IO) ---

io.on("connection", (socket) => {
  console.log("A user connected:", socket.id);

  // Handle sending messages
  socket.on("sendMessage", async ({ senderId, receiverId, text }) => {
    try {
      // Basic validation (you'd want more robust validation)
      if (!senderId || !receiverId || !text) {
        console.error("Invalid message data");
        return;
      }

      const newMessage = new Message({
        sender: senderId,
        receiver: receiverId,
        text: text,
      });
      await newMessage.save();

      // Emit the message to the receiver (if they are connected)
      // You would need a way to map user IDs to socket IDs in a real app
      // For simplicity, we'll just broadcast for now (not ideal for private chat)
      // A better approach: maintain a map of userId -> socketId(s)
      io.emit("receiveMessage", newMessage); // Emitting to all for demo
    } catch (error) {
      console.error("Error sending message:", error);
    }
  });

  // Handle disconnections
  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

// --- Call and Video Call System (Placeholder) ---
// Implementing real-time calls requires WebRTC, which is a complex topic
// involving STUN/TURN servers and peer-to-peer connections.
// This is a placeholder to acknowledge the feature.
console.log("Call and video call system requires WebRTC integration.");

// --- Server Start ---
server.listen(port, () => {
  // Use server.listen for Socket.IO
  console.log(`Backend server listening at http://localhost:${port}`);
});
