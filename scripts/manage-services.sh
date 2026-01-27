#!/bin/bash
# Service Manager for Investment AI Agent
# Prevents zombie processes and manages all microservices

SERVICES_DIR="/workspace/investment-ai-agent"
LOG_DIR="/tmp/investment-ai-services"
PID_FILE="$LOG_DIR/service-pids.txt"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Create log directory
mkdir -p "$LOG_DIR"

# Service configurations
declare -A SERVICES
SERVICES[portfolio]="apps/portfolio"
SERVICES[analysis]="apps/analysis"
SERVICES[market-data]="apps/market-data"
SERVICES[backtesting]="apps/backtesting"
SERVICES[data-ingestion]="apps/data-ingestion"
SERVICES[portfolio-db]="apps/portfolio-db"
SERVICES[notification]="apps/notification"
SERVICES[dashboard]="apps/dashboard"

# Ports for each service
declare -A PORTS
PORTS[portfolio]=3007
PORTS[analysis]=3003
PORTS[market-data]=3002
PORTS[backtesting]=3005
PORTS[data-ingestion]=3004
PORTS[portfolio-db]=3006
PORTS[notification]=3008
PORTS[dashboard]=3000

# Get process ID for a service on a port
get_pid_on_port() {
    local port=$1
    # Try multiple methods to find PID on port
    # Method 1: lsof
    local pid=$(lsof -ti:$port 2>/dev/null | head -1)
    if [ ! -z "$pid" ]; then
        echo $pid
        return 0
    fi

    # Method 2: ss/netstat
    pid=$(ss -tlnp 2>/dev/null | grep ":$port " | grep -oP 'pid=\K\d+' | head -1)
    if [ ! -z "$pid" ]; then
        echo $pid
        return 0
    fi

    # Method 3: netstat
    pid=$(netstat -tlnp 2>/dev/null | grep ":$port " | grep -oP 'pid=\K\d+' | head -1)
    if [ ! -z "$pid" ]; then
        echo $pid
        return 0
    fi

    # Method 4: fuser
    pid=$(fuser $port/tcp 2>/dev/null)
    if [ ! -z "$pid" ]; then
        echo $pid
        return 0
    fi

    echo ""
}

# Kill process on a port
kill_port() {
    local port=$1
    local pid=$(get_pid_on_port $port)
    if [ ! -z "$pid" ]; then
        echo -e "${YELLOW}Killing process $pid on port $port${NC}"
        kill -9 $pid 2>/dev/null
        sleep 1
    fi
}

# Check if a service is healthy
check_service_health() {
    local name=$1
    local port=${PORTS[$name]}

    if [ -z "$port" ]; then
        echo -e "${RED}Unknown service: $name${NC}"
        return 1
    fi

    local pid=$(get_pid_on_port $port)
    if [ -z "$pid" ]; then
        echo -e "${RED}$name is NOT running (port $port)${NC}"
        return 1
    fi

    # Try to reach the service
    local health_check=$(curl -s http://localhost:$port/api/ 2>&1 | head -1)
    if [[ $health_check == *"Cannot GET"* ]] || [[ $health_check == *"error"* ]]; then
        echo -e "${GREEN}$name is running on port $port (PID: $pid)${NC}"
        return 0
    else
        echo -e "${YELLOW}$name is running but not responding (PID: $pid)${NC}"
        return 1
    fi
}

# Start a service
start_service() {
    local name=$1
    local port=${PORTS[$name]}
    local service_dir=${SERVICES[$name]}

    if [ -z "$port" ] || [ -z "$service_dir" ]; then
        echo -e "${RED}Unknown service: $name${NC}"
        return 1
    fi

    echo -e "${GREEN}Starting $name...${NC}"

    # Kill any existing process on the port
    kill_port $port

    # Build if needed
    cd "$SERVICES_DIR/$service_dir"
    if [ ! -f "dist/main.js" ] && [ ! -f "dist/apps/*/main.js" ]; then
        echo "Building $name..."
        npm run build > /dev/null 2>&1
    fi

    # Start the service
    cd "$SERVICES_DIR"
    nohup node "$service_dir/dist/main.js" > "$LOG_DIR/$name.log" 2>&1 &
    local pid=$!
    echo $pid >> "$PID_FILE"

    # Wait for service to start
    sleep 3

    # Verify it's running
    if check_service_health $name > /dev/null 2>&1; then
        echo -e "${GREEN}$name started successfully (PID: $pid, Port: $port)${NC}"
        return 0
    else
        echo -e "${RED}Failed to start $name${NC}"
        return 1
    fi
}

# Stop a service
stop_service() {
    local name=$1
    local port=${PORTS[$name]}

    if [ -z "$port" ]; then
        echo -e "${RED}Unknown service: $name${NC}"
        return 1
    fi

    echo -e "${YELLOW}Stopping $name...${NC}"
    kill_port $port
    echo -e "${GREEN}$name stopped${NC}"
}

# Start all services
start_all() {
    echo -e "${GREEN}Starting all services...${NC}"

    # Start core services first
    start_service "portfolio"
    start_service "analysis"
    start_service "market-data"

    # Start optional services
    start_service "backtesting"
    start_service "data-ingestion"
    start_service "notification"

    # Don't auto-start dashboard (user starts it manually)
    echo -e "${YELLOW}Dashboard not started automatically. Use: $0 start dashboard${NC}"

    echo -e "${GREEN}All services started${NC}"
}

# Stop all services
stop_all() {
    echo -e "${YELLOW}Stopping all services...${NC}"

    for service in "${!SERVICES[@]}"; do
        stop_service "$service"
    done

    # Clean up PID file
    rm -f "$PID_FILE"

    echo -e "${GREEN}All services stopped${NC}"
}

# Restart all services
restart_all() {
    stop_all
    sleep 2
    start_all
}

# Show status of all services
status() {
    echo -e "${GREEN}=== Service Status ===${NC}"
    echo ""

    for service in "${!SERVICES[@]}"; do
        local port=${PORTS[$service]}
        local pid=$(get_pid_on_port $port)

        if [ -z "$pid" ]; then
            echo -e "${RED}$service: ${NC}Stopped (port $port)"
        else
            echo -e "${GREEN}$service: ${NC}Running (port $port, PID: $pid)"
        fi
    done

    echo ""
}

# Monitor and auto-restart failed services
monitor() {
    echo -e "${GREEN}Monitoring services... (Press Ctrl+C to stop)${NC}"

    while true; do
        for service in portfolio analysis market-data; do
            if ! check_service_health $service > /dev/null 2>&1; then
                echo -e "${RED}$(date): $service is down, restarting...${NC}"
                start_service $service
            fi
        done

        sleep 30
    done
}

# Main command handling
case "${1:-status}" in
    start)
        if [ -z "$2" ]; then
            start_all
        else
            start_service "$2"
        fi
        ;;
    stop)
        if [ -z "$2" ]; then
            stop_all
        else
            stop_service "$2"
        fi
        ;;
    restart)
        if [ -z "$2" ]; then
            restart_all
        else
            stop_service "$2"
            start_service "$2"
        fi
        ;;
    status)
        status
        ;;
    monitor)
        monitor
        ;;
    *)
        echo "Usage: $0 {start|stop|restart|status|monitor} [service_name]"
        echo ""
        echo "Available services: portfolio, analysis, market-data, backtesting, data-ingestion, notification, dashboard"
        echo ""
        echo "Examples:"
        echo "  $0 status              # Show status of all services"
        echo "  $0 start all           # Start all services"
        echo "  $0 start portfolio     # Start portfolio service only"
        echo "  $0 restart analysis    # Restart analysis service"
        echo "  $0 monitor             # Monitor and auto-restart services"
        exit 1
        ;;
esac
