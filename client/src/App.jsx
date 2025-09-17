import React, {
  useState,
  useEffect,
  useCallback,
  createContext,
  useContext,
  useRef,
} from "react";

// --- Configuration ---
// Replace with your actual backend API URL
const API_BASE_URL = "http://localhost:5000"; // IMPORTANT: Make sure this matches your backend port and includes /api if needed
const API_ENDPOINT = `${API_BASE_URL}/api`;

// --- Helper Functions ---
// Function to get token from localStorage
const getToken = () => localStorage.getItem("authToken");

// Function to make authenticated API requests
const apiRequest = async (
  url,
  method = "GET",
  body = null,
  isFormData = false
) => {
  const token = getToken();
  const headers = {};

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const config = {
    method,
    headers,
  };

  if (body) {
    config.body = isFormData ? body : JSON.stringify(body);
  }

  try {
    const response = await fetch(`${API_ENDPOINT}${url}`, config);

    // Check if response is JSON before parsing
    const contentType = response.headers.get("content-type");
    let data;
    if (contentType && contentType.indexOf("application/json") !== -1) {
      data = await response.json();
    } else {
      // Handle non-JSON responses if necessary, e.g., plain text
      data = { message: await response.text() }; // Wrap text in a message object
    }

    if (!response.ok) {
      // Throw an error with the message from the backend, or a default one
      throw new Error(data.message || `HTTP error! status: ${response.status}`);
    }
    return data;
  } catch (error) {
    console.error(`API request failed: ${method} ${url}`, error);
    // Re-throw the error so components can handle it (e.g., show error messages)
    throw error;
  }
};

// --- Context for Authentication ---
const AuthContext = createContext(null);

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null); // Stores user object { _id, username, email, ... }
  const [token, setToken] = useState(getToken()); // Initialize token from localStorage
  const [isLoading, setIsLoading] = useState(true); // Check auth status on initial load

  // Function to fetch user profile if token exists
  const fetchUserProfile = useCallback(async () => {
    const currentToken = getToken(); // Get the latest token
    if (currentToken) {
      try {
        setIsLoading(true);
        // The backend returns the user object directly on /auth/me
        const userData = await apiRequest("/auth/me");
        setUser(userData); // Set the full user object
        setToken(currentToken); // Ensure token state is synced
      } catch (error) {
        console.error("Failed to fetch user profile:", error);
        // Token might be invalid/expired, clear it
        localStorage.removeItem("authToken");
        setUser(null);
        setToken(null);
      } finally {
        setIsLoading(false);
      }
    } else {
      setUser(null); // No token, no user
      setToken(null);
      setIsLoading(false);
    }
  }, []);

  // Fetch user profile on initial mount or when token changes externally
  useEffect(() => {
    fetchUserProfile();
  }, [fetchUserProfile]); // Dependency ensures it runs once on mount

  const login = async (emailOrUsername, password) => {
    try {
      // Backend /auth/login returns { _id, username, email, ..., token }
      const data = await apiRequest("/auth/login", "POST", {
        emailOrUsername,
        password,
      });
      localStorage.setItem("authToken", data.token);
      // Exclude token from the user state object
      const { token: receivedToken, ...userData } = data;
      setUser(userData);
      setToken(receivedToken);
      return true; // Indicate success
    } catch (error) {
      console.error("Login failed:", error);
      throw error; // Re-throw for the component
    }
  };

  const register = async (username, email, password, bio = "") => {
    try {
      // Backend /auth/register returns { _id, username, email, ..., token }
      const data = await apiRequest("/auth/register", "POST", {
        username,
        email,
        password,
        bio,
      });
      localStorage.setItem("authToken", data.token);
      // Exclude token from the user state object
      const { token: receivedToken, ...userData } = data;
      setUser(userData);
      setToken(receivedToken);
      return true; // Indicate success
    } catch (error) {
      console.error("Registration failed:", error);
      throw error; // Re-throw for the component
    }
  };

  const logout = () => {
    localStorage.removeItem("authToken");
    setUser(null);
    setToken(null);
    // Optionally redirect to login page or handle state change in App component
  };

  const value = {
    user,
    token,
    isLoading, // Expose loading state for initial auth check
    login,
    register,
    logout,
    fetchUserProfile, // Expose fetchUserProfile if needed for manual refresh
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// Custom hook to use AuthContext
const useAuth = () => useContext(AuthContext);

// --- UI Components ---

// ** Error Message Component **
const ErrorMessage = ({ message }) => {
  if (!message) return null;
  return (
    <div
      className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mb-4"
      role="alert"
    >
      <span className="block sm:inline">{message}</span>
    </div>
  );
};

// ** Success Message Component **
const SuccessMessage = ({ message }) => {
  if (!message) return null;
  return (
    <div
      className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded relative mb-4"
      role="alert"
    >
      <span className="block sm:inline">{message}</span>
    </div>
  );
};

// ** Loading Spinner Component **
const LoadingSpinner = ({ fullScreen = false }) => (
  <div
    className={`flex justify-center items-center ${
      fullScreen ? "h-screen" : "py-8"
    }`}
  >
    <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
  </div>
);

// ** Auth Form Component (Login/Register) **
const AuthForm = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState(""); // Optional for registration
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { login, register } = useAuth(); // Use the context hook

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); // Clear previous errors
    setIsLoading(true);

    try {
      if (isLogin) {
        if (!email || !password) {
          throw new Error("Email/Username and Password are required.");
        }
        await login(email, password); // Use email field for both email/username
        // No navigation needed here, App component will re-render based on auth state
      } else {
        if (!username || !email || !password) {
          throw new Error("Username, Email, and Password are required.");
        }
        await register(username, email, password, bio);
        // No navigation needed here
      }
    } catch (err) {
      setError(
        err.message ||
          `Failed to ${isLogin ? "login" : "register"}. Please try again.`
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h2 className="text-2xl font-bold mb-6 text-center text-gray-800">
          {isLogin ? "Login" : "Register"}
        </h2>
        <ErrorMessage message={error} />
        <form onSubmit={handleSubmit}>
          {!isLogin && (
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="username"
              >
                Username
              </label>
              <input
                type="text"
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:ring-2 focus:ring-blue-500"
                required={!isLogin}
                disabled={isLoading}
              />
            </div>
          )}
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="email"
            >
              {isLogin ? "Email or Username" : "Email"}
            </label>
            <input
              type={isLogin ? "text" : "email"} // Allow text for login, enforce email for register
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              disabled={isLoading}
            />
          </div>
          <div className="mb-6">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="password"
            >
              Password
            </label>
            <input
              type="password"
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 mb-3 leading-tight focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
              minLength={isLogin ? undefined : 6} // Enforce minlength only for registration
              disabled={isLoading}
            />
          </div>
          {!isLogin && (
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="bio"
              >
                Bio (Optional)
              </label>
              <textarea
                id="bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows="2"
                maxLength="150"
                disabled={isLoading}
              />
            </div>
          )}
          <div className="flex items-center justify-between mb-4">
            <button
              type="submit"
              className={`w-full bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline ${
                isLoading ? "opacity-50 cursor-not-allowed" : ""
              }`}
              disabled={isLoading}
            >
              {isLoading ? "Processing..." : isLogin ? "Login" : "Register"}
            </button>
          </div>
        </form>
        <button
          onClick={() => {
            setIsLogin(!isLogin);
            setError("");
          }} // Clear error on switch
          className="text-center w-full text-sm text-blue-500 hover:text-blue-700"
          disabled={isLoading}
        >
          {isLogin
            ? "Need an account? Register"
            : "Already have an account? Login"}
        </button>
      </div>
    </div>
  );
};

// ** Post Component **
const Post = ({
  post,
  onLikeToggle,
  onCommentAdded,
  setCurrentPage,
  setProfileUsername,
}) => {
  const { user } = useAuth(); // Get current logged-in user
  const [commentText, setCommentText] = useState("");
  const [isCommenting, setIsCommenting] = useState(false);
  const [commentError, setCommentError] = useState("");

  if (!post || !post.user) {
    console.error("Incomplete post data:", post);
    return (
      <div className="text-red-500 p-4 border rounded mb-4 bg-red-50">
        Error: Post data is incomplete or missing user information.
      </div>
    ); // More visible error
  }

  const isLikedByCurrentUser = post.likes?.includes(user?._id); // Safely check if current user liked the post

  const handleLikeClick = async () => {
    if (!user) return; // Must be logged in to like
    try {
      // Call the API to like/unlike
      const updatedPostData = await apiRequest(
        `/posts/${post._id}/like`,
        "PUT"
      );
      // Notify the parent component (Feed) about the change
      onLikeToggle(post._id, updatedPostData.likes);
    } catch (error) {
      console.error("Failed to toggle like:", error);
      // Optionally show an error message to the user
    }
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    if (!user || !commentText.trim()) return; // Must be logged in and have text
    setIsCommenting(true);
    setCommentError("");
    try {
      const newComment = await apiRequest(
        `/posts/${post._id}/comments`,
        "POST",
        { text: commentText }
      );
      onCommentAdded(post._id, newComment); // Notify parent (Feed) to update the post's comments
      setCommentText(""); // Clear input field
    } catch (error) {
      console.error("Failed to add comment:", error);
      setCommentError(error.message || "Failed to post comment.");
    } finally {
      setIsCommenting(false);
    }
  };

  const navigateToUserProfile = () => {
    if (post.user.username) {
      setProfileUsername(post.user.username); // Set the username for the profile page
      setCurrentPage("profile"); // Navigate to the profile page
    }
  };

  // Fallback for profile picture
  const profilePicUrl = post.user.profilePicture
    ? `${API_BASE_URL}${post.user.profilePicture}`
    : "https://placehold.co/40x40/cccccc/ffffff?text=User";
  // Fallback for post image
  const postImageUrl = post.imageUrl ? `${API_BASE_URL}${post.imageUrl}` : null; // Use null if no image

  return (
    <div className="bg-white border border-gray-300 rounded-lg mb-6 shadow-sm overflow-hidden">
      {/* Post Header */}
      <div className="flex items-center p-3 border-b border-gray-200">
        <img
          src={profilePicUrl}
          alt={`${post.user.username}'s profile`}
          className="w-8 h-8 rounded-full mr-3 cursor-pointer object-cover"
          onClick={navigateToUserProfile}
          onError={(e) => {
            e.target.onerror = null;
            e.target.src = "https://placehold.co/40x40/cccccc/ffffff?text=U";
          }} // More robust fallback
        />
        <span
          className="font-semibold text-sm text-gray-800 cursor-pointer hover:underline"
          onClick={navigateToUserProfile}
        >
          {post.user.username}
        </span>
      </div>

      {/* Post Image */}
      {postImageUrl && (
        <img
          src={postImageUrl}
          alt={`Post by ${post.user.username}`}
          className="w-full h-auto object-cover" // Maintain aspect ratio
          onError={(e) => {
            e.target.onerror = null;
            e.target.src =
              "https://placehold.co/600x400/cccccc/ffffff?text=Image+Error";
          }} // Image load error fallback
        />
      )}
      {!postImageUrl && !post.caption && (
        <div className="p-4 text-gray-500 italic">
          This post has no image or caption.
        </div>
      )}

      {/* Post Actions (Like, Comment) */}
      <div className="p-3 flex items-center space-x-4">
        <button
          onClick={handleLikeClick}
          className="flex items-center space-x-1 text-gray-700 hover:text-red-500 focus:outline-none"
        >
          {/* Basic SVG Heart Icon */}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className={`h-6 w-6 ${
              isLikedByCurrentUser
                ? "text-red-500 fill-current"
                : "stroke-current"
            }`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4.318 6.318a4.5 4.5 0 016.364 0L12 7.5l1.318-1.182a4.5 4.5 0 116.364 6.364L12 21l-7.682-7.318a4.5 4.5 0 010-6.364z"
            />
          </svg>
          <span className="text-sm font-semibold">
            {post.likes?.length || 0} Likes
          </span>
        </button>
        {/* Comment Icon (Optional) */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6 text-gray-600"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
          />
        </svg>
      </div>

      {/* Post Caption */}
      {post.caption && (
        <div className="px-3 pb-2 text-sm text-gray-800">
          <span
            className="font-semibold mr-1 cursor-pointer hover:underline"
            onClick={navigateToUserProfile}
          >
            {post.user.username}
          </span>
          {post.caption}
        </div>
      )}

      {/* Comments Section */}
      <div className="px-3 pb-2 border-t border-gray-200 pt-2">
        <h4 className="text-xs font-semibold text-gray-500 mb-2">
          Comments ({post.comments?.length || 0})
        </h4>
        {post.comments && post.comments.length > 0 && (
          <div className="space-y-1 max-h-24 overflow-y-auto mb-2">
            {post.comments.slice(0, 3).map(
              (
                comment // Show latest 3 comments initially
              ) => (
                <div key={comment._id} className="text-sm">
                  <span className="font-semibold mr-1">
                    {comment.user?.username || "User"}
                  </span>
                  {comment.text}
                </div>
              )
            )}
            {post.comments.length > 3 && (
              <button className="text-xs text-gray-500 hover:underline">
                View all {post.comments.length} comments
              </button> // Placeholder for modal/expansion
            )}
          </div>
        )}
        {post.comments?.length === 0 && (
          <p className="text-xs text-gray-400 italic">No comments yet.</p>
        )}

        {/* Add Comment Form */}
        <form onSubmit={handleCommentSubmit} className="flex items-center mt-2">
          <input
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment..."
            className="flex-grow text-sm border border-gray-300 rounded-l-md p-2 focus:outline-none focus:ring-1 focus:ring-blue-500"
            disabled={isCommenting}
          />
          <button
            type="submit"
            className={`bg-blue-500 text-white px-3 py-2 text-sm font-semibold rounded-r-md hover:bg-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
              isCommenting ? "opacity-50 cursor-not-allowed" : ""
            }`}
            disabled={isCommenting || !commentText.trim()}
          >
            {isCommenting ? "..." : "Post"}
          </button>
        </form>
        <ErrorMessage message={commentError} />
      </div>
    </div>
  );
};

// ** Feed Component **
const Feed = ({ setCurrentPage, setProfileUsername }) => {
  const [posts, setPosts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const { user } = useAuth(); // Get current user for feed context if needed

  const fetchFeed = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const feedData = await apiRequest("/posts/feed"); // Assuming this returns an array of posts
      setPosts(feedData);
    } catch (err) {
      setError(err.message || "Failed to load feed.");
      console.error("Feed fetch error:", err);
    } finally {
      setIsLoading(false);
    }
  }, []); // No dependencies needed if it always fetches the logged-in user's feed

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]); // Fetch feed on component mount

  // Function to update likes locally without refetching the whole feed
  const handleLikeToggle = (postId, updatedLikes) => {
    setPosts((prevPosts) =>
      prevPosts.map((p) =>
        p._id === postId ? { ...p, likes: updatedLikes } : p
      )
    );
  };

  // Function to update comments locally
  const handleCommentAdded = (postId, newComment) => {
    setPosts((prevPosts) =>
      prevPosts.map((p) =>
        p._id === postId
          ? { ...p, comments: [...(p.comments || []), newComment] } // Add to existing comments or create new array
          : p
      )
    );
  };

  if (isLoading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="max-w-xl mx-auto py-4 px-2 md:px-0">
      <h2 className="text-xl font-semibold mb-4 text-center text-gray-700">
        Your Feed
      </h2>
      {posts.length === 0 && !isLoading && (
        <p className="text-center text-gray-500">
          Your feed is empty. Follow some users or create your first post!
        </p>
      )}
      {posts.map((post) => (
        <Post
          key={post._id}
          post={post}
          onLikeToggle={handleLikeToggle}
          onCommentAdded={handleCommentAdded}
          setCurrentPage={setCurrentPage}
          setProfileUsername={setProfileUsername}
        />
      ))}
      {/* Button to refresh feed */}
      <div className="text-center mt-4">
        <button
          onClick={fetchFeed}
          className="bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-medium py-2 px-4 rounded focus:outline-none"
          disabled={isLoading}
        >
          {isLoading ? "Refreshing..." : "Refresh Feed"}
        </button>
      </div>
    </div>
  );
};

// ** Profile Component **
const Profile = ({ username, setCurrentPage, setProfileUsername }) => {
  const [profileData, setProfileData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const { user: currentUser, fetchUserProfile: refreshCurrentUser } = useAuth(); // Get logged-in user and refresh function

  const fetchProfile = useCallback(async () => {
    if (!username) {
      setError("No username provided for profile.");
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const data = await apiRequest(`/users/${username}`);
      setProfileData(data);
      // Check if the current logged-in user is following this profile
      if (currentUser && data.followers) {
        setIsFollowing(
          data.followers.some((follower) => follower._id === currentUser._id)
        );
      } else {
        setIsFollowing(false); // Not logged in or no follower data
      }
    } catch (err) {
      setError(err.message || "Failed to load profile.");
      console.error("Profile fetch error:", err);
      setProfileData(null); // Clear profile data on error
    } finally {
      setIsLoading(false);
    }
  }, [username, currentUser]); // Depend on username and currentUser

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]); // Fetch profile when username changes or component mounts

  const handleFollowToggle = async () => {
    if (!currentUser || !profileData) return; // Must be logged in and profile loaded
    setFollowLoading(true);
    const action = isFollowing ? "unfollow" : "follow";
    const targetUserId = profileData._id;

    try {
      await apiRequest(`/users/${targetUserId}/${action}`, "PUT");
      // Optimistically update UI
      setIsFollowing(!isFollowing);
      // Update follower count locally (can be slightly off if many users interact simultaneously)
      setProfileData((prev) => ({
        ...prev,
        followersCount: isFollowing
          ? prev.followersCount - 1
          : prev.followersCount + 1,
        // Also update the followers array for consistency if needed, though less critical for display
        followers: isFollowing
          ? prev.followers.filter((f) => f._id !== currentUser._id)
          : [
              ...prev.followers,
              {
                _id: currentUser._id,
                username: currentUser.username,
                profilePicture: currentUser.profilePicture,
              },
            ], // Add basic current user info
      }));
      // Refresh the current user's profile data in context to update their 'following' list
      refreshCurrentUser();
    } catch (err) {
      console.error(`Failed to ${action} user:`, err);
      setError(`Failed to ${action}. Please try again.`);
      // Revert optimistic update if API call fails (optional)
      // setIsFollowing(isFollowing);
    } finally {
      setFollowLoading(false);
    }
  };

  if (isLoading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;
  if (!profileData)
    return (
      <div className="text-center py-10 text-gray-600">
        Profile not found or could not be loaded.
      </div>
    );

  const isOwnProfile = currentUser?._id === profileData._id;
  const profilePicUrl = profileData.profilePicture
    ? `${API_BASE_URL}${profileData.profilePicture}`
    : "https://placehold.co/150x150/cccccc/ffffff?text=User";

  return (
    <div className="max-w-2xl mx-auto p-4 bg-white shadow rounded-lg mt-4">
      {/* Profile Header */}
      <div className="flex flex-col sm:flex-row items-center sm:items-start space-y-4 sm:space-y-0 sm:space-x-6 mb-6">
        <img
          src={profilePicUrl}
          alt={`${profileData.username}'s profile`}
          className="w-24 h-24 sm:w-32 sm:h-32 rounded-full object-cover border-2 border-gray-300"
          onError={(e) => {
            e.target.onerror = null;
            e.target.src = "https://placehold.co/150x150/cccccc/ffffff?text=U";
          }}
        />
        <div className="flex-grow text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start space-x-4 mb-3">
            <h2 className="text-2xl font-light text-gray-800">
              {profileData.username}
            </h2>
            {/* Follow/Unfollow/Edit Button */}
            {currentUser && !isOwnProfile && (
              <button
                onClick={handleFollowToggle}
                disabled={followLoading}
                className={`px-4 py-1 text-sm font-semibold rounded border ${
                  isFollowing
                    ? "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    : "bg-blue-500 text-white border-blue-500 hover:bg-blue-600"
                } ${followLoading ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                {followLoading ? "..." : isFollowing ? "Following" : "Follow"}
              </button>
            )}
            {isOwnProfile && (
              <button className="px-4 py-1 text-sm font-semibold rounded border border-gray-300 text-gray-700 hover:bg-gray-50">
                Edit Profile {/* Placeholder */}
              </button>
            )}
          </div>

          {/* Stats */}
          <div className="flex justify-center sm:justify-start space-x-6 mb-3 text-sm text-gray-600">
            <span>
              <span className="font-semibold text-gray-800">
                {profileData.postsCount ?? 0}
              </span>{" "}
              posts
            </span>
            <span>
              <span className="font-semibold text-gray-800">
                {profileData.followersCount ?? 0}
              </span>{" "}
              followers
            </span>
            <span>
              <span className="font-semibold text-gray-800">
                {profileData.followingCount ?? 0}
              </span>{" "}
              following
            </span>
          </div>

          {/* Bio */}
          {profileData.bio && (
            <p className="text-sm text-gray-700">{profileData.bio}</p>
          )}
        </div>
      </div>

      {/* Separator */}
      <hr className="border-gray-300 my-4" />

      {/* Profile Posts Grid */}
      <div className="grid grid-cols-3 gap-1 md:gap-2">
        {profileData.posts && profileData.posts.length > 0 ? (
          profileData.posts.map((post) => (
            <div key={post._id} className="aspect-square bg-gray-100">
              {post.imageUrl ? (
                <img
                  src={`${API_BASE_URL}${post.imageUrl}`}
                  alt={post.caption || "User post"}
                  className="w-full h-full object-cover cursor-pointer" // Add onClick later to view post details
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src =
                      "https://placehold.co/300x300/e0e0e0/cccccc?text=Error";
                  }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs italic">
                  No Image
                </div> // Placeholder for posts without images
              )}
            </div>
          ))
        ) : (
          <p className="col-span-3 text-center text-gray-500 py-5">
            No posts yet.
          </p>
        )}
      </div>
    </div>
  );
};

// ** Create Post Component **
const CreatePost = ({ setCurrentPage }) => {
  const [caption, setCaption] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const fileInputRef = useRef(null); // Ref for the file input

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Basic validation (optional: add size/type checks)
      if (file.size > 5 * 1024 * 1024) {
        // 5MB limit like backend
        setError("Image file is too large (Max 5MB).");
        setImageFile(null);
        setPreview(null);
        e.target.value = null; // Reset file input
        return;
      }
      const allowedTypes = ["image/jpeg", "image/png", "image/gif"];
      if (!allowedTypes.includes(file.type)) {
        setError("Invalid file type. Please select a JPG, PNG, or GIF image.");
        setImageFile(null);
        setPreview(null);
        e.target.value = null; // Reset file input
        return;
      }

      setImageFile(file);
      setError(""); // Clear previous errors

      // Create image preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreview(reader.result);
      };
      reader.readAsDataURL(file);
    } else {
      setImageFile(null);
      setPreview(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!imageFile && !caption.trim()) {
      setError("Please add an image or a caption.");
      return;
    }
    setError("");
    setSuccess("");
    setIsLoading(true);

    const formData = new FormData();
    if (caption.trim()) {
      formData.append("caption", caption);
    }
    if (imageFile) {
      formData.append("image", imageFile); // 'image' must match the backend Multer field name
    }

    try {
      // Use apiRequest with isFormData = true
      await apiRequest("/posts", "POST", formData, true);
      setSuccess("Post created successfully!");
      // Clear form after success
      setCaption("");
      setImageFile(null);
      setPreview(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = null; // Reset file input visually
      }
      // Optionally navigate back to feed after a short delay
      setTimeout(() => {
        setCurrentPage("feed");
      }, 1500);
    } catch (err) {
      setError(err.message || "Failed to create post. Please try again.");
      console.error("Create post error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-8 p-6 bg-white rounded-lg shadow">
      <h2 className="text-2xl font-semibold text-center text-gray-800 mb-6">
        Create New Post
      </h2>
      <ErrorMessage message={error} />
      <SuccessMessage message={success} />
      <form onSubmit={handleSubmit}>
        {/* Image Upload */}
        <div className="mb-4">
          <label
            className="block text-gray-700 text-sm font-bold mb-2"
            htmlFor="imageUpload"
          >
            Image
          </label>
          <input
            ref={fileInputRef}
            type="file"
            id="imageUpload"
            accept="image/png, image/jpeg, image/gif" // Match backend filter
            onChange={handleImageChange}
            className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
            disabled={isLoading}
          />
          {preview && (
            <div className="mt-4 border rounded p-2">
              <p className="text-xs text-gray-600 mb-1">Preview:</p>
              <img
                src={preview}
                alt="Image preview"
                className="max-w-full h-auto rounded max-h-60 object-contain mx-auto"
              />
            </div>
          )}
        </div>

        {/* Caption */}
        <div className="mb-6">
          <label
            className="block text-gray-700 text-sm font-bold mb-2"
            htmlFor="caption"
          >
            Caption
          </label>
          <textarea
            id="caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write a caption..."
            rows="4"
            maxLength="2200" // Match backend limit
            className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            disabled={isLoading}
          />
        </div>

        {/* Submit Button */}
        <div className="flex items-center justify-center">
          <button
            type="submit"
            className={`w-full bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline ${
              isLoading ? "opacity-50 cursor-not-allowed" : ""
            }`}
            disabled={isLoading || (!imageFile && !caption.trim())} // Disable if no content
          >
            {isLoading ? "Posting..." : "Create Post"}
          </button>
        </div>
      </form>
    </div>
  );
};

// ** Navbar Component **
const Navbar = ({ currentPage, setCurrentPage, setProfileUsername }) => {
  const { user, logout } = useAuth(); // Get user and logout function

  const navigateToMyProfile = () => {
    if (user?.username) {
      setProfileUsername(user.username); // Set username for profile view
      setCurrentPage("profile"); // Navigate to profile page
    }
  };

  // Basic SVG Icons (Replace with better icons if needed)
  const HomeIcon = () => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-6 w-6"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
      />
    </svg>
  );
  const AddIcon = () => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-6 w-6"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
  const ProfileIcon = () => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-6 w-6"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  );
  const LogoutIcon = () => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-6 w-6"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
      />
    </svg>
  );

  return (
    <nav className="bg-white border-b border-gray-300 sticky top-0 z-10">
      <div className="max-w-4xl mx-auto px-4 py-2 flex justify-between items-center">
        {/* Logo/Brand */}
        <div
          className="text-xl font-semibold cursor-pointer text-gray-800"
          onClick={() => setCurrentPage("feed")} // Go to feed on logo click
        >
          Reactagram {/* Simple Text Logo */}
        </div>

        {/* Navigation Icons */}
        {user && ( // Only show nav icons if logged in
          <div className="flex items-center space-x-4 md:space-x-6">
            <button
              onClick={() => setCurrentPage("feed")}
              title="Feed"
              className={`p-1 rounded hover:bg-gray-100 ${
                currentPage === "feed" ? "text-blue-600" : "text-gray-600"
              }`}
            >
              <HomeIcon />
            </button>
            <button
              onClick={() => setCurrentPage("create")}
              title="Create Post"
              className={`p-1 rounded hover:bg-gray-100 ${
                currentPage === "create" ? "text-blue-600" : "text-gray-600"
              }`}
            >
              <AddIcon />
            </button>
            <button
              onClick={navigateToMyProfile}
              title="My Profile"
              className={`p-1 rounded hover:bg-gray-100 ${
                currentPage === "profile" && user?.username === profileUsername
                  ? "text-blue-600"
                  : "text-gray-600"
              }`} // Highlight if viewing own profile
            >
              <ProfileIcon />
            </button>
            <button
              onClick={logout}
              title="Logout"
              className="p-1 rounded text-red-500 hover:bg-red-50"
            >
              <LogoutIcon />
            </button>
          </div>
        )}
      </div>
    </nav>
  );
};

// --- Main App Component ---
function App() {
  const { user, isLoading: isAuthLoading } = useAuth(); // Get user and auth loading state
  const [currentPage, setCurrentPage] = useState("feed"); // Default page after login
  const [profileUsername, setProfileUsername] = useState(null); // Username for the profile page

  // Determine the component to render based on auth state and currentPage
  const renderPage = () => {
    if (isAuthLoading) {
      return <LoadingSpinner fullScreen={true} />; // Show full screen spinner during initial auth check
    }

    if (!user) {
      // If not logged in, always show AuthForm, regardless of currentPage state
      return <AuthForm />;
    }

    // If logged in, render based on currentPage
    switch (currentPage) {
      case "feed":
        return (
          <Feed
            setCurrentPage={setCurrentPage}
            setProfileUsername={setProfileUsername}
          />
        );
      case "profile":
        // Pass the currently selected username to the Profile component
        // If no username is set (e.g., direct navigation attempt without selection), maybe default to logged-in user?
        return (
          <Profile
            username={profileUsername || user.username}
            setCurrentPage={setCurrentPage}
            setProfileUsername={setProfileUsername}
          />
        );
      case "create":
        return <CreatePost setCurrentPage={setCurrentPage} />;
      // Add other cases for different pages (e.g., 'chat', 'settings') if needed
      default:
        // Fallback to feed if currentPage state is invalid
        setCurrentPage("feed"); // Reset state
        return (
          <Feed
            setCurrentPage={setCurrentPage}
            setProfileUsername={setProfileUsername}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* Render Navbar only if user is logged in and auth check is complete */}
      {!isAuthLoading && user && (
        <Navbar
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          setProfileUsername={setProfileUsername}
          profileUsername={profileUsername} // Pass current profile username for highlighting
        />
      )}
      <main>{renderPage()}</main>
    </div>
  );
}

// Wrap the App with the AuthProvider
// This default export is what would typically be rendered in index.js
export default function Root() {
  return (
    <AuthProvider>
      <App />
    </AuthProvider>
  );
}
